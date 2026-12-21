#pragma once
// ===========================================================================
// KalkMate — SPIFFS + File, semantyka 1:1 z libraries/FS (vfs_api) i
// libraries/SPIFFS rdzenia Arduino, na esp_vfs_spiffs_register.
//  - partycja: pierwsza typu data/spiffs (label NULL, jak Arduino) = "spiffs",
//  - punkt montowania "/spiffs"; sciezki firmware'u ("/notes.json") sa
//    doklejane do niego jak w Arduino ("/spiffs" + "/notes.json"),
//  - max_files = 10, format_if_mount_failed = false; begin(true) formatuje
//    tylko przy ESP_FAIL z rejestracji (jak Arduino), potem montuje ponownie,
//  - begin() przy juz zamontowanym = true bez ponownego montowania.
// File jest kopiowalnym uchwytem (shared_ptr) jak w Arduino; ostatnia kopia
// zamyka plik. Operacje FS (open/exists/remove/rename/mkdir) pod rekurencyjnym
// mutexem jak w Arduino; read/write na pliku bez blokady (jak w Arduino).
// ===========================================================================
#include <cstddef>
#include <cstdint>
#include <ctime>
#include <memory>
#include <string>

#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "kalk/core.h"

#define FILE_READ   "r"
#define FILE_WRITE  "w"
#define FILE_APPEND "a"

namespace fs {

enum SeekMode { SeekSet = 0, SeekCur = 1, SeekEnd = 2 };

class VFSImpl;
struct FileImpl;
using FileImplPtr = std::shared_ptr<FileImpl>;

class File {
 public:
  File(FileImplPtr p = FileImplPtr()) : _p(std::move(p)) {}

  size_t write(uint8_t c);
  size_t write(const uint8_t* buf, size_t size);
  int available();
  int read();
  int peek();
  void flush();
  size_t read(uint8_t* buf, size_t size);  // (size_t)-1 gdy plik niewazny (jak Arduino)
  size_t readBytes(char* buffer, size_t length) { return read((uint8_t*)buffer, length); }
  // Jak Stream::readStringUntil, ale bez 1 s oczekiwania na EOF (plik nie
  // "dosyla" danych — wynik identyczny).
  String readStringUntil(char terminator);
  String readString();

  bool seek(uint32_t pos, SeekMode mode);
  bool seek(uint32_t pos) { return seek(pos, SeekSet); }
  size_t position() const;  // (size_t)-1 przy bledzie
  size_t size() const;
  bool setBufferSize(size_t size);
  void close();
  operator bool() const;
  time_t getLastWrite();
  const char* path() const;
  const char* name() const;

  bool isDirectory();
  File openNextFile(const char* mode = FILE_READ);
  void rewindDirectory();

  // Print (podzbior)
  size_t print(const char* s);
  size_t print(const String& s) { return print(s.c_str()); }
  size_t print(char c) { return write((uint8_t)c); }
  size_t print(int v);
  size_t print(unsigned v);
  size_t print(long v);
  size_t print(unsigned long v);
  size_t println() { return print("\r\n"); }
  template <class T> size_t println(const T& v) { size_t n = print(v); return n + println(); }
  size_t printf(const char* fmt, ...) __attribute__((format(printf, 2, 3)));

 private:
  FileImplPtr _p;
};

class FS {
 public:
  explicit FS(std::shared_ptr<VFSImpl> impl) : _impl(std::move(impl)) {}
  File open(const char* path, const char* mode = FILE_READ, bool create = false);
  File open(const String& path, const char* mode = FILE_READ, bool create = false);
  bool exists(const char* path);
  bool exists(const String& path);
  bool remove(const char* path);
  bool remove(const String& path);
  bool rename(const char* pathFrom, const char* pathTo);
  bool rename(const String& pathFrom, const String& pathTo);
  bool mkdir(const char* path);
  bool mkdir(const String& path);
  bool rmdir(const char* path);
  bool rmdir(const String& path);
  const char* mountpoint();

 protected:
  std::shared_ptr<VFSImpl> _impl;
};

class SPIFFSFS : public FS {
 public:
  SPIFFSFS();
  ~SPIFFSFS();
  bool begin(bool formatOnFail = false, const char* basePath = "/spiffs", uint8_t maxOpenFiles = 10,
             const char* partitionLabel = NULL);
  bool format();
  size_t totalBytes();
  size_t usedBytes();
  void end();

 private:
  char* partitionLabel_;
};

}  // namespace fs

using fs::File;
using fs::FS;
using fs::SeekCur;
using fs::SeekEnd;
using fs::SeekMode;
using fs::SeekSet;

extern fs::SPIFFSFS SPIFFS;
