# Aplikacja KalkMate (ESP-IDF). Uklad modulow i kontrakty: ../ARCHITECTURE.md.
# Kazdy main/<grupa>/<modul>.cpp kompiluje sie sam (GLOB rekurencyjny) —
# agenci przenoszacy moduly NIE edytuja tego pliku. (Bez CONFIGURE_DEPENDS —
# IDF czyta ten plik tez w trybie skryptu, gdzie ta opcja jest bledem; nowy
# plik .cpp wymaga ponownej konfiguracji: pio robi ja, gdy zmieni sie ten
# katalog, w razie "undefined reference" — usun katalog builda.)
file(GLOB_RECURSE KALK_APP_SRCS
     "${CMAKE_CURRENT_SOURCE_DIR}/*.cpp" "${CMAKE_CURRENT_SOURCE_DIR}/*.c")

# esp32-camera (espressif/esp32-camera) dochodzi automatycznie z
# main/idf_component.yml — zaleznosci manifestu sa dopisywane do REQUIRES.
idf_component_register(
  SRCS ${KALK_APP_SRCS}
  INCLUDE_DIRS "."
  REQUIRES kalk_platform u8g2 qrcode
           esp_system esp_hw_support esp_rom esp_timer heap log freertos
           nvs_flash spiffs esp_wifi esp_netif esp_event esp_http_client esp-tls
           app_update esp_partition mbedtls esp_psram
           bt   # NimBLE (main/ble/, docs/ble-protocol.md)
)

# Jak w ../platformio.ini (build Arduino): OTA wymaga podpisu ECDSA.
target_compile_definitions(${COMPONENT_LIB} PRIVATE KALK_REQUIRE_SIGNED_OTA=1)

# Wersja testowa kamery (env esp32s3-idf-camtest w platformio.ini, jak env
# esp32s3-camtest w ../platformio.ini): kolejne zdjecia w wymuszonych trybach.
if(KALK_CAM_TEST_MODES)
  target_compile_definitions(${COMPONENT_LIB} PRIVATE KALK_CAM_TEST_MODES=1)
endif()
