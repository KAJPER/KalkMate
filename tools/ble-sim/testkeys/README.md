# !!! KLUCZE TESTOWE — NIGDY NIE UŻYWAĆ PRODUKCYJNIE !!!

`TEST_ONLY_fw_signing_private.pem` / `TEST_ONLY_fw_signing_public.pem` to para
ECDSA P-256 wygenerowana wyłącznie dla symulatora `kmsim` i testów `tools/ble-sim`.

- Klucz prywatny jest celowo w repozytorium — każdy może nim podpisać obraz,
  więc **nie daje żadnego bezpieczeństwa**.
- Prawdziwy firmware weryfikuje podpis kluczem produkcyjnym (`_OTA_PUBLIC_KEY_PEM`
  w `firmware-idf/main/net/ota_update.cpp`); klucz prywatny produkcyjny jest tylko
  na serwerze (`keys/firmware_signing.pem`) i NIE może trafić do tego katalogu.
- Obraz podpisany tym kluczem zostanie odrzucony przez każdy kalkulator z
  firmware produkcyjnym (`E_SIG`) — i tak ma być.
- Staging (zadanie SRV S4) może używać tej pary dla testowego wydania w osobnym
  katalogu stagingu.
