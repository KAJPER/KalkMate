# Warstwa platformy KalkMate na ESP-IDF (zamiast rdzenia Arduino).
# Kazdy plik src/*.cpp to osobny modul — dodawane automatycznie (GLOB),
# zeby rownolegla praca nad modulami nie wymagala edycji tego pliku.
file(GLOB KALK_PLATFORM_SRCS "${CMAKE_CURRENT_SOURCE_DIR}/src/*.cpp" "${CMAKE_CURRENT_SOURCE_DIR}/src/*.c")
idf_component_register(
  SRCS ${KALK_PLATFORM_SRCS}
  INCLUDE_DIRS "include"
  REQUIRES esp_timer esp_system driver esp_driver_gpio esp_driver_i2c esp_driver_spi esp_driver_usb_serial_jtag
           esp_adc nvs_flash spiffs vfs esp_wifi esp_netif esp_event esp_http_client esp-tls
           app_update esp_partition mbedtls esp_psram spi_flash log lwip
           u8g2
           espressif__esp32-camera bootloader_support
)
