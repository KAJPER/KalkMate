#pragma once
// SZABLON (atrapa) — skopiuj jako app/key_obfuscate.h (plik w .gitignore).
// Prawdziwy plik dekoduje klucz API z bajtow XOR w runtime (ten sam
// mechanizm co src/key_obfuscate.h w wersji Arduino). Kontrakt:
//   inline const char* kalkApiKey();   // wskaznik wazny przez caly czas pracy
inline const char* kalkApiKey() { return "dev-dummy-key"; }
