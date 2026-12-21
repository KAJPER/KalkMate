// KalkMate — SPIFFS/File na VFS ESP-IDF. Logika 1:1 z Arduino FS.cpp,
// vfs_api.cpp i SPIFFS.cpp (te same sciezki bledow i wartosci zwracane).
#include "kalk/fs.h"

#include <dirent.h>
#include <sys/stat.h>
#include <unistd.h>

#include <cerrno>
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cstring>

#include "esp_log.h"
#include "esp_spiffs.h"
#include "esp_task_wdt.h"
#include "freertos/task.h"

#ifndef ACCESSPERMS
#define ACCESSPERMS 0777
#endif

static const char* TAG = "FS";
#define DEFAULT_FILE_BUFFER_SIZE 4096

namespace fs {

// ---- blokada FS (rekurencyjny mutex, jak FSLockGuard w Arduino) --------------
namespace {
class LockGuard {
 public:
  explicit LockGuard(SemaphoreHandle_t m) : m_(m) { if (m_) xSemaphoreTakeRecursive(m_, portMAX_DELAY); }
  ~LockGuard() { if (m_) xSemaphoreGiveRecursive(m_); }
  LockGuard(const LockGuard&) = delete;
  LockGuard& operator=(const LockGuard&) = delete;

 private:
  SemaphoreHandle_t m_;
};

// Sklejenie "<mountpoint><path>" (malloc jak w Arduino; nullptr przy braku pamieci).
char* joinPath(const char* mp, const char* p) {
  size_t len = strlen(mp) + strlen(p) + 1;
  char* t = (char*)malloc(len);
  if (t) snprintf(t, len, "%s%s", mp, p);
  return t;
}

const char* pathToFileName(const char* path) {
  size_t i = 0, pos = 0;
  for (const char* p = path; *p; ++p) {
    i++;
    if (*p == '/' || *p == '\\') pos = i;
  }
  return path + pos;
}
}  // namespace

// ---- VFSImpl ------------------------------------------------------------------
class VFSImpl {
 public:
  virtual ~VFSImpl() {
    if (_mtx) vSemaphoreDelete(_mtx);
  }
  FileImplPtr open(const char* fpath, const char* mode, bool create);
  virtual bool exists(const char* fpath);
  bool rename(const char* pathFrom, const char* pathTo);
  bool remove(const char* fpath);
  bool mkdir(const char* fpath);
  bool rmdir(const char* fpath);

  void mountpoint(const char* mp) {
    _mountpoint = mp;
    if (mp && !_mtx) {
      _mtx = xSemaphoreCreateRecursiveMutex();
      if (!_mtx) ESP_LOGW(TAG, "Failed to create recursive mutex for filesystem in mountpoint %s", mp);
    }
  }
  const char* mountpoint() const { return _mountpoint; }

 protected:
  const char* _mountpoint = nullptr;  // jak Arduino: wskaznik na basePath (literal)
  SemaphoreHandle_t _mtx = nullptr;
  friend struct FileImpl;
};

// ---- FileImpl (VFSFileImpl) ----------------------------------------------------
struct FileImpl {
  FileImpl(VFSImpl* fs, const char* fpath, const char* mode);
  ~FileImpl() { close(); }
  FileImpl(const FileImpl&) = delete;
  FileImpl& operator=(const FileImpl&) = delete;

  void close();
  bool valid() const { return (_isDirectory && _d != nullptr) || _f != nullptr; }
  void getStat() const;
  size_t write(const uint8_t* buf, size_t size);
  size_t read(uint8_t* buf, size_t size);
  void flush();
  bool seek(uint32_t pos, SeekMode mode);
  size_t position() const;
  size_t size() const;
  FileImplPtr openNextFile(const char* mode);

  VFSImpl* _fs;
  FILE* _f = nullptr;
  DIR* _d = nullptr;
  char* _path = nullptr;
  bool _isDirectory = false;
  mutable struct stat _stat {};
  mutable bool _written = false;
};

FileImpl::FileImpl(VFSImpl* fs, const char* fpath, const char* mode) : _fs(fs) {
  if (!mode) {
    ESP_LOGW(TAG, "mode is NULL, using default read mode");
    mode = "r";
  }
  char* temp = joinPath(_fs->_mountpoint, fpath);
  if (!temp) return;
  _path = strdup(fpath);
  if (!_path) {
    ESP_LOGE(TAG, "strdup(%s) failed", fpath);
    free(temp);
    return;
  }
  if (mode[0] == 'r') {
    _f = fopen(temp, mode);
    if (_f) {
      if (fstat(fileno(_f), &_stat) == 0 && S_ISDIR(_stat.st_mode)) {
        fclose(_f);
        _f = nullptr;
        _d = opendir(temp);
        _isDirectory = (_d != nullptr);
        if (!_d) ESP_LOGE(TAG, "opendir(%s) failed", temp);
      } else {
        _isDirectory = false;
        if (_stat.st_blksize == 0) setvbuf(_f, NULL, _IOFBF, DEFAULT_FILE_BUFFER_SIZE);
      }
    } else {
      // Brak pliku: Arduino probuje opendir (SPIFFS jest plaski — opendir
      // zwykle sie udaje, stad SPIFFS.exists() sprawdza !isDirectory()).
      int fopen_errno = errno;
      struct stat dir_stat;
      int stat_rc = stat(temp, &dir_stat);
      bool statIsFile = (stat_rc == 0 && !S_ISDIR(dir_stat.st_mode));
      if (!statIsFile) {
        _d = opendir(temp);
        _isDirectory = (_d != nullptr);
      } else {
        ESP_LOGE(TAG, "fopen(%s, %s) failed: %d (%s)", temp, mode, fopen_errno, strerror(fopen_errno));
      }
    }
  } else {
    _isDirectory = false;
    _f = fopen(temp, mode);
    if (!_f) ESP_LOGE(TAG, "fopen(%s) failed", temp);
    if (!stat(temp, &_stat)) {
      if (_f && (_stat.st_blksize == 0)) setvbuf(_f, NULL, _IOFBF, DEFAULT_FILE_BUFFER_SIZE);
    } else {
      ESP_LOGE(TAG, "stat(%s) failed", temp);
    }
  }
  free(temp);
}

void FileImpl::close() {
  if (_path) {
    free(_path);
    _path = nullptr;
  }
  if (_isDirectory && _d) {
    closedir(_d);
    _d = nullptr;
    _isDirectory = false;
  } else if (_f) {
    fclose(_f);
    _f = nullptr;
  }
}

void FileImpl::getStat() const {
  if (!_path) return;
  char* temp = joinPath(_fs->_mountpoint, _path);
  if (!temp) return;
  if (!stat(temp, &_stat)) _written = false;
  free(temp);
}

size_t FileImpl::write(const uint8_t* buf, size_t size) {
  if (_isDirectory || !_f || !buf || !size) return 0;
  _written = true;
  return fwrite(buf, 1, size, _f);
}

size_t FileImpl::read(uint8_t* buf, size_t size) {
  if (_isDirectory || !_f || !buf || !size) return 0;
  return fread(buf, 1, size, _f);
}

void FileImpl::flush() {
  if (_isDirectory || !_f) return;
  fflush(_f);
  fsync(fileno(_f));
}

bool FileImpl::seek(uint32_t pos, SeekMode mode) {
  if (_isDirectory || !_f) return false;
  return fseek(_f, pos, mode) == 0;
}

size_t FileImpl::position() const {
  if (_isDirectory || !_f) return 0;
  return ftell(_f);
}

// Jak Arduino: rozmiar ze stat (przy otwarciu / po zapisie stat sciezki —
// dane w buforze stdio jeszcze niewypchniete nie sa liczone).
size_t FileImpl::size() const {
  if (_isDirectory || !_f) return 0;
  if (_written) getStat();
  return _stat.st_size;
}

FileImplPtr FileImpl::openNextFile(const char* mode) {
  if (!_isDirectory || !_d) return FileImplPtr();
  struct dirent* file = readdir(_d);
  if (file == NULL) return FileImplPtr();
  if (file->d_type != DT_REG && file->d_type != DT_DIR) return openNextFile(mode);
  size_t pathLen = strlen(_path);
  size_t fileNameLen = strlen(file->d_name);
  size_t nameLen = pathLen + fileNameLen + 2;
  char* name = (char*)malloc(nameLen);
  if (name == NULL) return FileImplPtr();
  if ((file->d_name[0] != '/') && (_path[pathLen - 1] != '/')) {
    snprintf(name, nameLen, "%s/%s", _path, file->d_name);
  } else {
    snprintf(name, nameLen, "%s%s", _path, file->d_name);
  }
  FileImplPtr p = std::make_shared<FileImpl>(_fs, name, mode);
  free(name);
  return p;
}

// ---- VFSImpl: operacje na sciezkach ----------------------------------------------
FileImplPtr VFSImpl::open(const char* fpath, const char* mode, bool create) {
  LockGuard lock(_mtx);
  if (!_mountpoint) {
    ESP_LOGE(TAG, "File system is not mounted");
    return FileImplPtr();
  }
  if (!fpath || fpath[0] != '/') {
    ESP_LOGE(TAG, "%s does not start with /", fpath ? fpath : "(null)");
    return FileImplPtr();
  }
  if (mode && mode[0] != 'r' && create) {
    // Tworzenie katalogow posrednich (jak Arduino; na SPIFFS zwykle zbedne).
    char* folder = (char*)malloc(strlen(fpath) + 1);
    if (!folder) {
      ESP_LOGE(TAG, "Folder name malloc failed");
      return FileImplPtr();
    }
    int start_index = 0;
    int end_index = 0;
    const char* token = strchr(fpath + 1, '/');
    if (token != NULL) end_index = (int)(token - fpath);
    while (token != NULL) {
      memcpy(folder, fpath + start_index, end_index - start_index);
      folder[end_index - start_index] = '\0';
      if (!VFSImpl::mkdir(folder)) {
        ESP_LOGE(TAG, "Creating folder: %s failed!", folder);
        free(folder);
        return FileImplPtr();
      }
      token = strchr(token + 1, '/');
      if (token != NULL) {
        end_index = (int)(token - fpath);
        memset(folder, 0, strlen(folder));
      }
    }
    free(folder);
  }
  return std::make_shared<FileImpl>(this, fpath, mode);
}

bool VFSImpl::exists(const char* fpath) {
  LockGuard lock(_mtx);
  if (!_mountpoint) {
    ESP_LOGE(TAG, "File system is not mounted");
    return false;
  }
  FileImpl f(this, fpath, "r");
  if (f.valid()) {
    f.close();
    return true;
  }
  return false;
}

bool VFSImpl::rename(const char* pathFrom, const char* pathTo) {
  LockGuard lock(_mtx);
  if (!_mountpoint) {
    ESP_LOGE(TAG, "File system is not mounted");
    return false;
  }
  if (!pathFrom || pathFrom[0] != '/' || !pathTo || pathTo[0] != '/') {
    ESP_LOGE(TAG, "bad arguments");
    return false;
  }
  char* temp1 = joinPath(_mountpoint, pathFrom);
  if (!temp1) {
    ESP_LOGE(TAG, "malloc failed");
    return false;
  }
  char* temp2 = joinPath(_mountpoint, pathTo);
  if (!temp2) {
    free(temp1);
    ESP_LOGE(TAG, "malloc failed");
    return false;
  }
  int rc = ::rename(temp1, temp2);
  free(temp1);
  free(temp2);
  return rc == 0;
}

bool VFSImpl::remove(const char* fpath) {
  LockGuard lock(_mtx);
  if (!_mountpoint) {
    ESP_LOGE(TAG, "File system is not mounted");
    return false;
  }
  if (!fpath || fpath[0] != '/') {
    ESP_LOGE(TAG, "bad arguments");
    return false;
  }
  char* temp = joinPath(_mountpoint, fpath);
  if (!temp) {
    ESP_LOGE(TAG, "malloc failed");
    return false;
  }
  int rc = unlink(temp);
  free(temp);
  return rc == 0;
}

bool VFSImpl::mkdir(const char* fpath) {
  LockGuard lock(_mtx);
  if (!_mountpoint) {
    ESP_LOGE(TAG, "File system is not mounted");
    return false;
  }
  char* temp = joinPath(_mountpoint, fpath);
  if (!temp) {
    ESP_LOGE(TAG, "malloc failed");
    return false;
  }
  struct stat st;
  if (stat(temp, &st) == 0) {
    free(temp);
    if (S_ISDIR(st.st_mode)) return true;
    ESP_LOGE(TAG, "%s is a file", fpath);
    return false;
  }
  DIR* d = opendir(temp);
  if (d) {
    closedir(d);
    free(temp);
    return true;
  }
  int rc = ::mkdir(temp, ACCESSPERMS);
  free(temp);
  return rc == 0;
}

bool VFSImpl::rmdir(const char* fpath) {
  LockGuard lock(_mtx);
  if (!_mountpoint) {
    ESP_LOGE(TAG, "File system is not mounted");
    return false;
  }
  if (strcmp(_mountpoint, "/spiffs") == 0) {
    ESP_LOGE(TAG, "rmdir is unnecessary in SPIFFS");
    return false;
  }
  char* temp = joinPath(_mountpoint, fpath);
  if (!temp) {
    ESP_LOGE(TAG, "malloc failed");
    return false;
  }
  int rc = ::rmdir(temp);
  free(temp);
  return rc == 0;
}

// SPIFFSImpl: exists = plik otwiera sie do odczytu i NIE jest katalogiem.
namespace {
class SPIFFSImpl : public VFSImpl {
 public:
  bool exists(const char* path) override {
    FileImplPtr p = open(path, "r", false);
    return p && p->valid() && !p->_isDirectory;
  }
};
}  // namespace

// ---- File ------------------------------------------------------------------------
File::operator bool() const { return _p != nullptr && _p->valid(); }

size_t File::write(uint8_t c) {
  if (!*this) return 0;
  return _p->write(&c, 1);
}
size_t File::write(const uint8_t* buf, size_t size) {
  if (!*this) return 0;
  return _p->write(buf, size);
}
int File::available() {
  if (!*this) return 0;
  size_t fileSize = _p->size();
  size_t filePosition = _p->position();
  return filePosition < fileSize ? (int)(fileSize - filePosition) : 0;
}
int File::read() {
  if (!*this) return -1;
  uint8_t result;
  if (_p->read(&result, 1) != 1) return -1;
  return result;
}
size_t File::read(uint8_t* buf, size_t size) {
  if (!*this) return (size_t)-1;
  return _p->read(buf, size);
}
int File::peek() {
  if (!*this) return -1;
  size_t curPos = _p->position();
  int result = read();
  seek((uint32_t)curPos, SeekSet);
  return result;
}
void File::flush() {
  if (!*this) return;
  _p->flush();
}
bool File::seek(uint32_t pos, SeekMode mode) {
  if (!*this) return false;
  return _p->seek(pos, mode);
}
size_t File::position() const {
  if (!*this) return (size_t)-1;
  return _p->position();
}
size_t File::size() const {
  if (!*this) return 0;
  return _p->size();
}
bool File::setBufferSize(size_t size) {
  if (!*this) return false;
  if (_p->_isDirectory || !_p->_f) return false;
  return setvbuf(_p->_f, NULL, _IOFBF, size) == 0;
}
void File::close() {
  if (_p) {
    _p->close();
    _p = nullptr;
  }
}
time_t File::getLastWrite() {
  if (!*this) return 0;
  _p->getStat();
  return _p->_stat.st_mtime;
}
const char* File::path() const {
  if (!*this) return nullptr;
  return _p->_path;
}
const char* File::name() const {
  if (!*this) return nullptr;
  return pathToFileName(_p->_path);
}
bool File::isDirectory() {
  if (!*this) return false;
  return _p->_isDirectory;
}
File File::openNextFile(const char* mode) {
  if (!*this) return File();
  return File(_p->openNextFile(mode));
}
void File::rewindDirectory() {
  if (!*this) return;
  if (!_p->_isDirectory || !_p->_d) return;
  rewinddir(_p->_d);
}

String File::readStringUntil(char terminator) {
  String ret;
  int c = read();
  while (c >= 0 && c != terminator) {
    ret += (char)c;
    c = read();
  }
  return ret;
}
String File::readString() {
  String ret;
  int c = read();
  while (c >= 0) {
    ret += (char)c;
    c = read();
  }
  return ret;
}

size_t File::print(const char* s) {
  if (!s) return 0;
  return write((const uint8_t*)s, strlen(s));
}
size_t File::print(int v) { return print((long)v); }
size_t File::print(unsigned v) { return print((unsigned long)v); }
size_t File::print(long v) {
  char b[24];
  snprintf(b, sizeof(b), "%ld", v);
  return print(b);
}
size_t File::print(unsigned long v) {
  char b[24];
  snprintf(b, sizeof(b), "%lu", v);
  return print(b);
}
size_t File::printf(const char* fmt, ...) {
  char loc[64];
  va_list ap;
  va_start(ap, fmt);
  int len = vsnprintf(loc, sizeof(loc), fmt, ap);
  va_end(ap);
  if (len < 0) return 0;
  if ((size_t)len < sizeof(loc)) return write((const uint8_t*)loc, (size_t)len);
  char* buf = (char*)malloc((size_t)len + 1);
  if (!buf) return 0;
  va_start(ap, fmt);
  vsnprintf(buf, (size_t)len + 1, fmt, ap);
  va_end(ap);
  size_t n = write((const uint8_t*)buf, (size_t)len);
  free(buf);
  return n;
}

// ---- FS ---------------------------------------------------------------------------
File FS::open(const String& path, const char* mode, bool create) { return open(path.c_str(), mode, create); }
File FS::open(const char* path, const char* mode, bool create) {
  if (!_impl) return File();
  return File(_impl->open(path, mode, create));
}
bool FS::exists(const char* path) { return _impl ? _impl->exists(path) : false; }
bool FS::exists(const String& path) { return exists(path.c_str()); }
bool FS::remove(const char* path) { return _impl ? _impl->remove(path) : false; }
bool FS::remove(const String& path) { return remove(path.c_str()); }
bool FS::rename(const char* a, const char* b) { return _impl ? _impl->rename(a, b) : false; }
bool FS::rename(const String& a, const String& b) { return rename(a.c_str(), b.c_str()); }
bool FS::mkdir(const char* path) { return _impl ? _impl->mkdir(path) : false; }
bool FS::mkdir(const String& path) { return mkdir(path.c_str()); }
bool FS::rmdir(const char* path) { return _impl ? _impl->rmdir(path) : false; }
bool FS::rmdir(const String& path) { return rmdir(path.c_str()); }
const char* FS::mountpoint() { return _impl ? _impl->mountpoint() : NULL; }

// ---- SPIFFSFS -----------------------------------------------------------------------
SPIFFSFS::SPIFFSFS() : FS(std::make_shared<SPIFFSImpl>()), partitionLabel_(NULL) {}

SPIFFSFS::~SPIFFSFS() {
  if (partitionLabel_) {
    free(partitionLabel_);
    partitionLabel_ = NULL;
  }
}

bool SPIFFSFS::begin(bool formatOnFail, const char* basePath, uint8_t maxOpenFiles, const char* partitionLabel) {
  if (partitionLabel_) {
    free(partitionLabel_);
    partitionLabel_ = NULL;
  }
  if (partitionLabel) partitionLabel_ = strdup(partitionLabel);

  if (esp_spiffs_mounted(partitionLabel_)) {
    ESP_LOGW(TAG, "SPIFFS Already Mounted!");
    return true;
  }

  esp_vfs_spiffs_conf_t conf = {};
  conf.base_path = basePath;
  conf.partition_label = partitionLabel_;
  conf.max_files = maxOpenFiles;
  conf.format_if_mount_failed = false;

  esp_err_t err = esp_vfs_spiffs_register(&conf);
  // Jak Arduino: format TYLKO przy ESP_FAIL (nieudany mount), nie przy np.
  // ESP_ERR_NOT_FOUND (brak partycji) czy ESP_ERR_NO_MEM.
  if (err == ESP_FAIL && formatOnFail) {
    if (format()) err = esp_vfs_spiffs_register(&conf);
  }
  if (err != ESP_OK) {
    ESP_LOGE(TAG, "Mounting SPIFFS failed! Error: %d", (int)err);
    return false;
  }
  _impl->mountpoint(basePath);
  return true;
}

void SPIFFSFS::end() {
  if (esp_spiffs_mounted(partitionLabel_)) {
    esp_err_t err = esp_vfs_spiffs_unregister(partitionLabel_);
    if (err) {
      ESP_LOGE(TAG, "Unmounting SPIFFS failed! Error: %d", (int)err);
      return;
    }
    _impl->mountpoint(NULL);
  }
}

// Jak Arduino: wycisza logi i zdejmuje IDLE rdzenia 0 z TWDT na czas formatu
// (format 3.4 MB trwa sekundy), potem przywraca.
bool SPIFFSFS::format() {
  esp_log_level_set("*", ESP_LOG_NONE);
  TaskHandle_t idle_0 = xTaskGetIdleTaskHandleForCore(0);
  bool wdt_active = idle_0 != NULL && esp_task_wdt_status(idle_0) == ESP_OK &&
                    esp_task_wdt_delete(idle_0) == ESP_OK;
  esp_err_t err = esp_spiffs_format(partitionLabel_);
  if (wdt_active) {
    if (esp_task_wdt_add(idle_0) != ESP_OK) ESP_LOGE(TAG, "Failed to add Core 0 IDLE task to WDT");
  }
  esp_log_level_set("*", (esp_log_level_t)CONFIG_LOG_DEFAULT_LEVEL);
  if (err) {
    ESP_LOGE(TAG, "Formatting SPIFFS failed! Error: %d", (int)err);
    return false;
  }
  return true;
}

size_t SPIFFSFS::totalBytes() {
  size_t total, used;
  if (esp_spiffs_info(partitionLabel_, &total, &used)) return 0;
  return total;
}

size_t SPIFFSFS::usedBytes() {
  size_t total, used;
  if (esp_spiffs_info(partitionLabel_, &total, &used)) return 0;
  return used;
}

}  // namespace fs

fs::SPIFFSFS SPIFFS;
