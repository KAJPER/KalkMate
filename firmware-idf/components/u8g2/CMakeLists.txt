# U8g2 2.36.18 (olikraus/u8g2) — tylko biblioteka C (src/ = kopia src/clib z
# PlatformIO libdeps, bez warstwy C++/Arduino). Licencja: LICENSE (BSD-2).
# Warstwe C++ (klasa U8G2_SSD1322_..., callbacki SPI/GPIO na ESP-IDF) daje
# kalk_platform: kalk/display.h. Nieuzywane fonty/sterowniki usuwa linker
# (--gc-sections), tak jak w buildzie Arduino.
file(GLOB U8G2_SRCS "${CMAKE_CURRENT_SOURCE_DIR}/src/*.c")
idf_component_register(
  SRCS ${U8G2_SRCS}
  INCLUDE_DIRS "src"
)
# Kod zewnetrzny — wyciszamy jego ostrzezenia (nie dotyczy kodu KalkMate).
target_compile_options(${COMPONENT_LIB} PRIVATE -w)
# Jak w Arduino: lista pinow w u8x8_t (u8x8_SetPin, callback GPIO). Musi byc
# PUBLIC — zmienia uklad struktury u8x8_t widziany przez kod KalkMate.
target_compile_definitions(${COMPONENT_LIB} PUBLIC U8X8_USE_PINS)
