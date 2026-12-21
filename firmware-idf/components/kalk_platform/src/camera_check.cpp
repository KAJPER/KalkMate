// KalkMate — kontrola zaleznosci kamery (esp32-camera + img_converters).
// Nie jest portem ../src/camera.h (to robi integrator); zapewnia tylko, ze
// naglowki i symbole uzywane przez camera.h kompiluja sie i linkuja z
// CONFIG_SPIRAM. kalkCameraLinkCheck() wystarczy raz zawolac (np. w tescie),
// zeby linker sprawdzil komplet symboli.
#include "esp_camera.h"
#include "img_converters.h"
#include "sdkconfig.h"

#if !CONFIG_SPIRAM
#error "esp32-camera w KalkMate wymaga PSRAM (bufory UXGA/QXGA w PSRAM)"
#endif

extern "C" bool kalkCameraLinkCheck() {
  // Symbole, ktorych uzywa camera.h (esp_camera_*, fmt2jpg_cb, fmt2jpg).
  const void* syms[] = {
      reinterpret_cast<const void*>(&esp_camera_init),
      reinterpret_cast<const void*>(&esp_camera_deinit),
      reinterpret_cast<const void*>(&esp_camera_fb_get),
      reinterpret_cast<const void*>(&esp_camera_fb_return),
      reinterpret_cast<const void*>(&esp_camera_sensor_get),
      reinterpret_cast<const void*>(&fmt2jpg_cb),
      reinterpret_cast<const void*>(&fmt2jpg),
  };
  bool ok = true;
  for (const void* s : syms) ok = ok && s != nullptr;
  return ok;
}
