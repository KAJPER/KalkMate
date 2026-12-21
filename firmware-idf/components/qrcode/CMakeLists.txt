# ricmoo/QRCode 0.0.1 (MIT, plik LICENSE) — kopia 1:1 biblioteki z lib_deps
# buildu Arduino (../platformio.ini: ricmoo/QRCode@^0.0.1). Uzywa jej
# net/account_screen (QR z Device ID).
idf_component_register(
  SRCS "src/qrcode.c"
  INCLUDE_DIRS "include"
)
# Kod zewnetrzny — wyciszamy jego ostrzezenia (#pragma mark, x < 0 na uint8_t).
target_compile_options(${COMPONENT_LIB} PRIVATE -w)
