#pragma once
// ===========================================================================
// KalkMate — aktualizacja firmware (zamiennik biblioteki Arduino "Update")
// na natywnym esp_ota_ops. Podzbior API uzywany przez ../src/ota_update.h:
// begin/write/end/abort/isFinished/hasError/getError/errorString/printError
// (+ size/progress/remaining/isRunning/clearError/canRollBack/rollBack).
//
// Semantyka jak Arduino (Updater.cpp, rdzen 3.x/4.x):
//  - begin(size): tylko U_FLASH, cel = esp_ota_get_next_update_partition();
//    size > partycja -> UPDATE_ERROR_SIZE, size==0 -> UPDATE_ERROR_SIZE.
//  - write(): bufor 4 KB, zapis porcjami sektorowymi; pierwszy bajt obrazu
//    musi byc 0xE9 (UPDATE_ERROR_MAGIC_BYTE); zwraca liczbe przyjetych bajtow.
//  - end(evenIfRemaining): waliduje obraz (esp_ota_end -> esp_image_verify,
//    suma/SHA-256 obrazu) i DOPIERO wtedy przelacza partycje startowa.
//    Po sukcesie stan jest zerowany jak w Arduino (isFinished() == true).
//  - blad/abort: partycja startowa nietknieta; pierwszy sektor niedokonczonego
//    obrazu jest kasowany (odpowiednik arduinowego "magic byte na koncu" —
//    urwany obraz nie ma naglowka 0xE9, wiec nie jest bootowalny).
//  - Flash Encryption: esp_ota_write szyfruje zapis, gdy eFuse go wlacza
//    (tak samo jak ESP.partitionWrite w Arduino). Szyfrowanych obrazow
//    (setupCrypt) firmware nie uzywa — nie zaimplementowane.
// ===========================================================================
#include <cstddef>
#include <cstdint>

#include "esp_partition.h"
#include "kalk/core.h"

#define UPDATE_ERROR_OK           (0)
#define UPDATE_ERROR_WRITE        (1)
#define UPDATE_ERROR_ERASE        (2)
#define UPDATE_ERROR_READ         (3)
#define UPDATE_ERROR_SPACE        (4)
#define UPDATE_ERROR_SIZE         (5)
#define UPDATE_ERROR_STREAM       (6)
#define UPDATE_ERROR_MD5          (7)
#define UPDATE_ERROR_MAGIC_BYTE   (8)
#define UPDATE_ERROR_ACTIVATE     (9)
#define UPDATE_ERROR_NO_PARTITION (10)
#define UPDATE_ERROR_BAD_ARGUMENT (11)
#define UPDATE_ERROR_ABORT        (12)

#define UPDATE_SIZE_UNKNOWN 0xFFFFFFFF

#define U_FLASH   0
#define U_SPIFFS  101   // tylko stala dla zgodnosci — begin() zwroci BAD_ARGUMENT

class UpdateClass {
 public:
  bool begin(size_t size = UPDATE_SIZE_UNKNOWN, int command = U_FLASH, int ledPin = -1,
             uint8_t ledOn = LOW, const char* label = nullptr);
  size_t write(uint8_t* data, size_t len);
  bool end(bool evenIfRemaining = false);
  void abort();

  void printError(SerialPort& out);
  const char* errorString();

  uint8_t getError() const { return error_; }
  void clearError() { error_ = UPDATE_ERROR_OK; }
  bool hasError() const { return error_ != UPDATE_ERROR_OK; }
  bool isRunning() const { return size_ > 0; }
  bool isFinished() const { return progress_ == size_; }
  size_t size() const { return size_; }
  size_t progress() const { return progress_; }
  size_t remaining() const { return size_ - progress_; }

  // Ostatni kod esp_err_t z esp_ota_* (diagnostyka; brak w Arduino).
  int lastEspError() const { return espErr_; }

  // Czy druga partycja OTA ma obraz (magic 0xE9) / ustaw ja jako startowa.
  bool canRollBack();
  bool rollBack();

 private:
  void reset_();
  void abort_(uint8_t err);
  bool writeBuffer_();

  uint8_t error_ = UPDATE_ERROR_OK;
  uint8_t* buffer_ = nullptr;
  size_t bufferLen_ = 0;
  size_t size_ = 0;
  size_t progress_ = 0;
  const esp_partition_t* partition_ = nullptr;
  uint32_t handle_ = 0;   // esp_ota_handle_t; 0 = brak aktywnej sesji
  bool touched_ = false;  // czy cokolwiek zapisano/skasowano w partycji docelowej
  int espErr_ = 0;
};

extern UpdateClass Update;

// Odpowiednik bloku CONFIG_APP_ROLLBACK_ENABLE z initArduino()
// (cores/esp32/esp32-hal-misc.c): jesli biezacy obraz jest w stanie
// ESP_OTA_IMG_PENDING_VERIFY, od razu oznacz go jako VALID (albo cofnij, gdy
// verifyOta() zwroci false). WOLAC JAKO PIERWSZE w app_main (przed
// kalkPlatformInit/nvs_flash_init) — bez tego bootloader z rollbackiem cofnie
// nowa wersje przy nastepnym restarcie, a esp_ota_begin odmowi kolejnej
// aktualizacji (ESP_ERR_OTA_ROLLBACK_INVALID_STATE). Idempotentne.
// Wlasny mechanizm NVS "ota_rb" z ota_update.h dziala niezaleznie od tego.
void kalkOtaBootInit();

// Haki jak w Arduino (slabe; mozna nadpisac w aplikacji):
// verifyOta() — false = obraz odrzucony i rollback z restartem;
// verifyRollbackLater() — true = nie zatwierdzaj w kalkOtaBootInit().
bool verifyOta();
bool verifyRollbackLater();
