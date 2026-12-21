cmake_minimum_required(VERSION 3.16)
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
# Wersja w esp_app_desc = FW_VERSION z main/app/config.h (OTA porownuje wersje).
file(STRINGS "${CMAKE_CURRENT_LIST_DIR}/main/app/config.h" _kalk_fwv REGEX "^#define FW_VERSION ")
string(REGEX REPLACE ".*\"([^\"]+)\".*" "\\1" PROJECT_VER "${_kalk_fwv}")
project(kalkmate)
