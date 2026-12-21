// KalkMate — inicjalizacja platformy. Patrz kalk/platform.h.
#include "kalk/platform.h"

#include "esp_err.h"
#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_partition.h"
#include "nvs_flash.h"

static const char* TAG = "platform";

// NVS: 1:1 z initArduino() (cores/esp32/esp32-hal-misc.c). UWAGA: przy
// NO_FREE_PAGES / NEW_VERSION_FOUND Arduino KASUJE cala partycje NVS
// (esp_partition_erase_range, nie nvs_flash_erase) i inicjalizuje ponownie —
// odwzorowane celowo identycznie, zeby zachowanie po OTA Arduino->IDF nie
// roznilo sie od dotychczasowego. Inne bledy: tylko log, bez kasowania.
// TODO(hw): NEW_VERSION_FOUND wystapi, gdyby Arduino (IDF 6.x) zapisal NVS w
// nowszym formacie stron niz IDF 5.5 (dzis oba 0xfe). Na egzemplarzu z danymi
// sprawdzic po OTA, ze Wi-Fi/kod AI/token przetrwaly (brak logu "NVS erased").
static void initNvs() {
  esp_err_t err = nvs_flash_init();
  if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
    const esp_partition_t* partition =
        esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_NVS, NULL);
    if (partition != NULL) {
      ESP_LOGE(TAG, "NVS init: %s -> NVS erased", esp_err_to_name(err));
      err = esp_partition_erase_range(partition, 0, partition->size);
      if (!err) {
        err = nvs_flash_init();
      } else {
        ESP_LOGE(TAG, "Failed to format the broken NVS partition!");
      }
    } else {
      ESP_LOGE(TAG, "Could not find NVS partition");
    }
  }
  if (err) {
    ESP_LOGE(TAG, "Failed to initialize NVS! Error: %d", (int)err);
  }
}

void kalkPlatformInit() {
  static bool done = false;
  if (done) return;
  done = true;

  initNvs();

  // Siec: robione TU (nie w module Wi-Fi). ESP_ERR_INVALID_STATE = juz zrobione.
  esp_err_t err = esp_netif_init();
  if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
    ESP_LOGE(TAG, "esp_netif_init failed: %s", esp_err_to_name(err));
  }
  err = esp_event_loop_create_default();
  if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
    ESP_LOGE(TAG, "esp_event_loop_create_default failed: %s", esp_err_to_name(err));
  }
}
