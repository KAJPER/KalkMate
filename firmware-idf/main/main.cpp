// KalkMate — punkt wejscia wersji ESP-IDF (odpowiednik initArduino + loopTask).
#include "kalk/update.h"
#include "kalk/platform.h"
#include "app/app.h"

extern "C" void app_main(void) {
  kalkOtaBootInit();   // NAJPIERW: zatwierdzenie obrazu OTA (inaczej bootloader cofnie wersje)
  kalkPlatformInit();  // NVS (jak Arduino), esp_netif, petla zdarzen
  appStart();          // zadanie petli: 24 KB stosu, rdzen 1, prio 1 — app_main wraca
}
