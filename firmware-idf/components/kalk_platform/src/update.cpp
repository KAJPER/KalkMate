// KalkMate — UpdateClass (podzbior Arduino Update) na esp_ota_ops.
// Wzorzec: framework-arduinoespressif32/libraries/Update/src/Updater.cpp
// oraz initArduino() z cores/esp32/esp32-hal-misc.c (zatwierdzanie obrazu).
#include "kalk/update.h"

#include <new>

#include "esp_err.h"
#include "esp_image_format.h"
#include "esp_log.h"
#include "esp_ota_ops.h"
#include "sdkconfig.h"
#include "spi_flash_mmap.h"

static const char* TAG = "kalk_ota";

UpdateClass Update;

// Te same napisy co Arduino (_err2str) — trafiaja do logow ota_update.h.
static const char* errToStr(uint8_t e) {
  switch (e) {
    case UPDATE_ERROR_OK: return "No Error";
    case UPDATE_ERROR_WRITE: return "Flash Write Failed";
    case UPDATE_ERROR_ERASE: return "Flash Erase Failed";
    case UPDATE_ERROR_READ: return "Flash Read Failed";
    case UPDATE_ERROR_SPACE: return "Not Enough Space";
    case UPDATE_ERROR_SIZE: return "Bad Size Given";
    case UPDATE_ERROR_STREAM: return "Stream Read Timeout";
    case UPDATE_ERROR_MD5: return "MD5 Check Failed";
    case UPDATE_ERROR_MAGIC_BYTE: return "Wrong Magic Byte";
    case UPDATE_ERROR_ACTIVATE: return "Could Not Activate The Firmware";
    case UPDATE_ERROR_NO_PARTITION: return "Partition Could Not be Found";
    case UPDATE_ERROR_BAD_ARGUMENT: return "Bad Argument";
    case UPDATE_ERROR_ABORT: return "Aborted";
    default: return "UNKNOWN";
  }
}

// Arduino _partitionIsBootable: pierwszy bajt partycji == 0xE9
// (esp_partition_read odszyfrowuje, gdy partycja jest szyfrowana).
static bool partitionIsBootable(const esp_partition_t* p) {
  uint8_t b[16];
  if (!p || esp_partition_read(p, 0, b, sizeof(b)) != ESP_OK) return false;
  return b[0] == ESP_IMAGE_HEADER_MAGIC;
}

void UpdateClass::reset_() {
  delete[] buffer_;
  buffer_ = nullptr;
  bufferLen_ = 0;
  progress_ = 0;
  size_ = 0;
}

void UpdateClass::abort_(uint8_t err) {
  if (handle_ != 0) {
    esp_ota_abort(handle_);
    handle_ = 0;
    // Urwany obraz nie moze miec naglowka 0xE9 (w Arduino naglowek byl
    // zapisywany dopiero w end()). Wystarczy skasowac pierwszy sektor.
    if (touched_ && partition_) {
      esp_err_t e = esp_partition_erase_range(partition_, 0, SPI_FLASH_SEC_SIZE);
      if (e != ESP_OK) ESP_LOGE(TAG, "kasowanie naglowka niepelnego obrazu: %s", esp_err_to_name(e));
    }
  }
  reset_();
  error_ = err;
}

void UpdateClass::abort() { abort_(UPDATE_ERROR_ABORT); }

bool UpdateClass::begin(size_t size, int command, int ledPin, uint8_t ledOn, const char* label) {
  (void)ledPin;   // dioda postepu — firmware jej nie uzywa
  (void)ledOn;
  (void)label;    // Arduino tez ignoruje label
  if (size_ > 0) {
    ESP_LOGW(TAG, "already running");
    return false;
  }
  reset_();
  error_ = UPDATE_ERROR_OK;
  espErr_ = ESP_OK;

  if (size == 0) {
    error_ = UPDATE_ERROR_SIZE;
    return false;
  }
  if (command != U_FLASH) {
    // Aktualizacja SPIFFS/FAT nie jest uzywana przez firmware.
    error_ = UPDATE_ERROR_BAD_ARGUMENT;
    ESP_LOGE(TAG, "bad command %d", command);
    return false;
  }
  partition_ = esp_ota_get_next_update_partition(nullptr);
  if (!partition_ || partition_ == esp_ota_get_running_partition()) {
    error_ = UPDATE_ERROR_NO_PARTITION;
    return false;
  }
  if (size == UPDATE_SIZE_UNKNOWN) {
    size = partition_->size;
  } else if (size > partition_->size) {
    error_ = UPDATE_ERROR_SIZE;
    ESP_LOGE(TAG, "too large %u > %u", (unsigned)size, (unsigned)partition_->size);
    return false;
  }

  // W Arduino obraz jest juz zatwierdzony przed setup(); tutaj na wypadek,
  // gdyby app_main nie zawolal kalkOtaBootInit() (inaczej esp_ota_begin
  // zwroci ESP_ERR_OTA_ROLLBACK_INVALID_STATE).
  kalkOtaBootInit();

  buffer_ = new (std::nothrow) uint8_t[SPI_FLASH_SEC_SIZE];
  if (!buffer_) {
    ESP_LOGE(TAG, "_buffer allocation failed");   // Arduino: false bez kodu bledu
    return false;
  }
  // Kasowanie sektor po sektorze w trakcie zapisu (jak Arduino), a nie calej
  // partycji z gory — begin() nie blokuje na kilka sekund.
  esp_ota_handle_t h = 0;
  esp_err_t err = esp_ota_begin(partition_, OTA_WITH_SEQUENTIAL_WRITES, &h);
  if (err != ESP_OK) {
    espErr_ = err;
    ESP_LOGE(TAG, "esp_ota_begin: %s", esp_err_to_name(err));
    reset_();
    error_ = (err == ESP_ERR_OTA_ROLLBACK_INVALID_STATE) ? UPDATE_ERROR_ACTIVATE : UPDATE_ERROR_NO_PARTITION;
    return false;
  }
  handle_ = h;
  touched_ = false;
  size_ = size;
  return true;
}

bool UpdateClass::writeBuffer_() {
  if (progress_ == 0 && buffer_[0] != ESP_IMAGE_HEADER_MAGIC) {
    abort_(UPDATE_ERROR_MAGIC_BYTE);
    return false;
  }
  touched_ = true;   // od tej chwili partycja docelowa jest naruszona
  esp_err_t err = esp_ota_write(handle_, buffer_, bufferLen_);
  if (err != ESP_OK) {
    espErr_ = err;
    ESP_LOGE(TAG, "esp_ota_write @%u: %s", (unsigned)progress_, esp_err_to_name(err));
    abort_(err == ESP_ERR_OTA_VALIDATE_FAILED ? UPDATE_ERROR_MAGIC_BYTE : UPDATE_ERROR_WRITE);
    return false;
  }
  progress_ += bufferLen_;
  bufferLen_ = 0;
  return true;
}

size_t UpdateClass::write(uint8_t* data, size_t len) {
  if (hasError() || !isRunning()) return 0;
  // Arduino porownuje z remaining() bez bajtow w buforze — tu dokladnie,
  // zeby nadmiar nie utknal po cichu w buforze.
  if (len > remaining() - bufferLen_) {
    abort_(UPDATE_ERROR_SPACE);
    return 0;
  }
  size_t left = len;
  while (bufferLen_ + left > SPI_FLASH_SEC_SIZE) {
    size_t toBuff = SPI_FLASH_SEC_SIZE - bufferLen_;
    memcpy(buffer_ + bufferLen_, data + (len - left), toBuff);
    bufferLen_ += toBuff;
    if (!writeBuffer_()) return len - left;
    left -= toBuff;
  }
  memcpy(buffer_ + bufferLen_, data + (len - left), left);
  bufferLen_ += left;
  if (bufferLen_ == remaining()) {
    if (!writeBuffer_()) return len - left;
  }
  return len;
}

bool UpdateClass::end(bool evenIfRemaining) {
  if (hasError() || size_ == 0) return false;
  if (!isFinished() && !evenIfRemaining) {
    ESP_LOGE(TAG, "premature end: res:%u, pos:%u/%u", (unsigned)getError(), (unsigned)progress_, (unsigned)size_);
    abort_(UPDATE_ERROR_ABORT);
    return false;
  }
  if (evenIfRemaining) {
    if (bufferLen_ > 0 && !writeBuffer_()) return false;
    size_ = progress_;
  }

  // Walidacja calego obrazu (naglowek, segmenty, suma, SHA-256) PRZED
  // zmiana partycji startowej. esp_ota_end zwalnia uchwyt zawsze.
  esp_err_t err = esp_ota_end(handle_);
  handle_ = 0;
  if (err != ESP_OK) {
    espErr_ = err;
    ESP_LOGE(TAG, "esp_ota_end: %s", esp_err_to_name(err));
    // Obraz niepoprawny — usun naglowek, zeby nie byl bootowalny.
    if (partition_) esp_partition_erase_range(partition_, 0, SPI_FLASH_SEC_SIZE);
    reset_();
    error_ = UPDATE_ERROR_ACTIVATE;
    return false;
  }
  if (!partitionIsBootable(partition_)) {
    reset_();
    error_ = UPDATE_ERROR_READ;
    return false;
  }
  err = esp_ota_set_boot_partition(partition_);
  if (err != ESP_OK) {
    espErr_ = err;
    ESP_LOGE(TAG, "esp_ota_set_boot_partition: %s", esp_err_to_name(err));
    reset_();
    error_ = UPDATE_ERROR_ACTIVATE;
    return false;
  }
  reset_();   // jak Arduino _verifyEnd(): size=progress=0 -> isFinished()
  return true;
}

void UpdateClass::printError(SerialPort& out) { out.println(errToStr(error_)); }

const char* UpdateClass::errorString() { return errToStr(error_); }

bool UpdateClass::canRollBack() {
  if (buffer_) return false;   // aktualizacja w toku
  return partitionIsBootable(esp_ota_get_next_update_partition(nullptr));
}

bool UpdateClass::rollBack() {
  if (buffer_) return false;
  const esp_partition_t* p = esp_ota_get_next_update_partition(nullptr);
  return partitionIsBootable(p) && esp_ota_set_boot_partition(p) == ESP_OK;
}

// ---- zatwierdzanie obrazu po OTA (initArduino) ------------------------------

__attribute__((weak)) bool verifyOta() { return true; }
__attribute__((weak)) bool verifyRollbackLater() { return false; }

void kalkOtaBootInit() {
#ifdef CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE
  static bool done = false;
  if (done) return;
  done = true;
  if (verifyRollbackLater()) return;
  const esp_partition_t* running = esp_ota_get_running_partition();
  esp_ota_img_states_t state;
  if (esp_ota_get_state_partition(running, &state) != ESP_OK) return;   // np. brak wpisu w otadata
  if (state != ESP_OTA_IMG_PENDING_VERIFY) return;
  if (verifyOta()) {
    esp_err_t err = esp_ota_mark_app_valid_cancel_rollback();
    if (err != ESP_OK) ESP_LOGE(TAG, "mark_app_valid: %s", esp_err_to_name(err));
  } else {
    ESP_LOGE(TAG, "OTA verification failed! Start rollback to the previous version ...");
    esp_ota_mark_app_invalid_rollback_and_reboot();
  }
#endif
}
