cmake_minimum_required(VERSION 3.16)
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
# Wersja w esp_app_desc = FW_VERSION z main/app/config.h (OTA porownuje wersje).
# Wersja testowa kamery (-DKALK_CAM_TEST_MODES=1 z platformio.ini, env
# esp32s3-idf-camtest): KALK_TEST_VERSION z tego samego pliku.
if(KALK_CAM_TEST_MODES)
  file(STRINGS "${CMAKE_CURRENT_LIST_DIR}/main/app/config.h" _kalk_fwv REGEX "^#define KALK_TEST_VERSION \"")
else()
  file(STRINGS "${CMAKE_CURRENT_LIST_DIR}/main/app/config.h" _kalk_fwv REGEX "^#define FW_VERSION \"")
endif()
string(REGEX REPLACE ".*\"([^\"]+)\".*" "\\1" PROJECT_VER "${_kalk_fwv}")
project(kalkmate)
