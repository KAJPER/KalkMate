// hw/camera.cpp — kamera OV2640/OV5640: init JPEG/podglad, zdjecie, AEC/AWB/AF
// TODO(port): przenieść z src/camera.h (+ src/ov5640_af_fw.h jako prywatny hw/ov5640_af_fw.h) (grupa G1); szczegoly: ARCHITECTURE.md
#if __has_include("esp_camera.h")
#include "hw/camera.h"
#endif
