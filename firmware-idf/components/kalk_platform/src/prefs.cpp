// KalkMate — Preferences na NVS. Logika 1:1 z Arduino Preferences.cpp
// (te same warunki, typy NVS, commit po kazdym zapisie, wartosci zwracane).
#include "kalk/prefs.h"

#include <cstring>
#include <vector>

#include "esp_log.h"
#include "nvs.h"
#include "nvs_flash.h"

static const char* TAG = "Preferences";

Preferences::Preferences() : _handle(0), _started(false), _readOnly(false) {}

Preferences::~Preferences() { end(); }

bool Preferences::begin(const char* name, bool readOnly, const char* partition_label) {
  if (_started) return false;
  _readOnly = readOnly;
  esp_err_t err = ESP_OK;
  if (partition_label != NULL) {
    err = nvs_flash_init_partition(partition_label);
    if (err) {
      ESP_LOGE(TAG, "nvs_flash_init_partition failed: %s", esp_err_to_name(err));
      return false;
    }
    err = nvs_open_from_partition(partition_label, name, readOnly ? NVS_READONLY : NVS_READWRITE, &_handle);
  } else {
    err = nvs_open(name, readOnly ? NVS_READONLY : NVS_READWRITE, &_handle);
  }
  if (err) {
    // Np. NOT_FOUND przy readOnly gdy namespace jeszcze nie istnieje.
    // Namespace jeszcze nie istnieje (pierwszy start / po resecie) to stan
    // oczekiwany, nie blad — nie zasmiecamy logu produkcyjnego.
    if (readOnly && err == ESP_ERR_NVS_NOT_FOUND) ESP_LOGD(TAG, "nvs_open: %s (brak namespace)", name);
    else ESP_LOGE(TAG, "nvs_open failed: %s", esp_err_to_name(err));
    return false;
  }
  _started = true;
  return true;
}

void Preferences::end() {
  if (!_started) return;
  nvs_close(_handle);
  _started = false;
}

bool Preferences::clear() {
  if (!_started || _readOnly) return false;
  esp_err_t err = nvs_erase_all(_handle);
  if (err) {
    ESP_LOGE(TAG, "nvs_erase_all fail: %s", esp_err_to_name(err));
    return false;
  }
  err = nvs_commit(_handle);
  if (err) {
    ESP_LOGE(TAG, "nvs_commit fail: %s", esp_err_to_name(err));
    return false;
  }
  return true;
}

bool Preferences::remove(const char* key) {
  if (!_started || !key || _readOnly) return false;
  esp_err_t err = nvs_erase_key(_handle, key);
  if (err) {
    ESP_LOGE(TAG, "nvs_erase_key fail: %s %s", key, esp_err_to_name(err));
    return false;
  }
  err = nvs_commit(_handle);
  if (err) {
    ESP_LOGE(TAG, "nvs_commit fail: %s %s", key, esp_err_to_name(err));
    return false;
  }
  return true;
}

// ---- zapis --------------------------------------------------------------------
// Wspolny schemat Arduino: warunki -> nvs_set_X -> nvs_commit -> rozmiar typu.
template <typename T, typename SetFn>
static size_t putScalar(uint32_t h, bool started, bool readOnly, const char* key, T value,
                        SetFn setFn, const char* fnName) {
  if (!started || !key || readOnly) return 0;
  esp_err_t err = setFn(h, key, value);
  if (err) {
    ESP_LOGE(TAG, "%s fail: %s %s", fnName, key, esp_err_to_name(err));
    return 0;
  }
  err = nvs_commit(h);
  if (err) {
    ESP_LOGE(TAG, "nvs_commit fail: %s %s", key, esp_err_to_name(err));
    return 0;
  }
  return sizeof(T);
}

size_t Preferences::putChar(const char* key, int8_t value) {
  return putScalar(_handle, _started, _readOnly, key, value, nvs_set_i8, "nvs_set_i8");
}
size_t Preferences::putUChar(const char* key, uint8_t value) {
  return putScalar(_handle, _started, _readOnly, key, value, nvs_set_u8, "nvs_set_u8");
}
size_t Preferences::putShort(const char* key, int16_t value) {
  return putScalar(_handle, _started, _readOnly, key, value, nvs_set_i16, "nvs_set_i16");
}
size_t Preferences::putUShort(const char* key, uint16_t value) {
  return putScalar(_handle, _started, _readOnly, key, value, nvs_set_u16, "nvs_set_u16");
}
size_t Preferences::putInt(const char* key, int32_t value) {
  return putScalar(_handle, _started, _readOnly, key, value, nvs_set_i32, "nvs_set_i32");
}
size_t Preferences::putUInt(const char* key, uint32_t value) {
  return putScalar(_handle, _started, _readOnly, key, value, nvs_set_u32, "nvs_set_u32");
}
size_t Preferences::putLong(const char* key, int32_t value) { return putInt(key, value); }
size_t Preferences::putULong(const char* key, uint32_t value) { return putUInt(key, value); }
size_t Preferences::putLong64(const char* key, int64_t value) {
  return putScalar(_handle, _started, _readOnly, key, value, nvs_set_i64, "nvs_set_i64");
}
size_t Preferences::putULong64(const char* key, uint64_t value) {
  return putScalar(_handle, _started, _readOnly, key, value, nvs_set_u64, "nvs_set_u64");
}
size_t Preferences::putFloat(const char* key, const float_t value) {
  return putBytes(key, (const void*)&value, sizeof(float_t));
}
size_t Preferences::putDouble(const char* key, const double_t value) {
  return putBytes(key, (const void*)&value, sizeof(double_t));
}
size_t Preferences::putBool(const char* key, const bool value) {
  return putUChar(key, (uint8_t)(value ? 1 : 0));
}

size_t Preferences::putString(const char* key, const char* value) {
  if (!_started || !key || !value || _readOnly) return 0;
  esp_err_t err = nvs_set_str(_handle, key, value);
  if (err) {
    ESP_LOGE(TAG, "nvs_set_str fail: %s %s", key, esp_err_to_name(err));
    return 0;
  }
  err = nvs_commit(_handle);
  if (err) {
    ESP_LOGE(TAG, "nvs_commit fail: %s %s", key, esp_err_to_name(err));
    return 0;
  }
  return strlen(value);
}
size_t Preferences::putString(const char* key, const String value) { return putString(key, value.c_str()); }
size_t Preferences::putString(const char* key, const std::string& value) { return putString(key, value.c_str()); }

size_t Preferences::putBytes(const char* key, const void* value, size_t len) {
  if (!_started || !key || !value || !len || _readOnly) return 0;
  esp_err_t err = nvs_set_blob(_handle, key, value, len);
  if (err) {
    ESP_LOGE(TAG, "nvs_set_blob fail: %s %s", key, esp_err_to_name(err));
    return 0;
  }
  err = nvs_commit(_handle);
  if (err) {
    ESP_LOGE(TAG, "nvs_commit fail: %s %s", key, esp_err_to_name(err));
    return 0;
  }
  return len;
}

// ---- odczyt -------------------------------------------------------------------
PreferenceType Preferences::getType(const char* key) {
  if (!_started || !key || strlen(key) > 15) return PT_INVALID;
  int8_t mt1;
  uint8_t mt2;
  int16_t mt3;
  uint16_t mt4;
  int32_t mt5;
  uint32_t mt6;
  int64_t mt7;
  uint64_t mt8;
  size_t len = 0;
  if (nvs_get_i8(_handle, key, &mt1) == ESP_OK) return PT_I8;
  if (nvs_get_u8(_handle, key, &mt2) == ESP_OK) return PT_U8;
  if (nvs_get_i16(_handle, key, &mt3) == ESP_OK) return PT_I16;
  if (nvs_get_u16(_handle, key, &mt4) == ESP_OK) return PT_U16;
  if (nvs_get_i32(_handle, key, &mt5) == ESP_OK) return PT_I32;
  if (nvs_get_u32(_handle, key, &mt6) == ESP_OK) return PT_U32;
  if (nvs_get_i64(_handle, key, &mt7) == ESP_OK) return PT_I64;
  if (nvs_get_u64(_handle, key, &mt8) == ESP_OK) return PT_U64;
  if (nvs_get_str(_handle, key, NULL, &len) == ESP_OK) return PT_STR;
  if (nvs_get_blob(_handle, key, NULL, &len) == ESP_OK) return PT_BLOB;
  return PT_INVALID;
}

bool Preferences::isKey(const char* key) { return getType(key) != PT_INVALID; }

// Arduino: przy bledzie (brak klucza / inny typ) zwraca defaultValue, log_v.
template <typename T, typename GetFn>
static T getScalar(uint32_t h, bool started, const char* key, T defaultValue, GetFn getFn,
                   const char* fnName) {
  T value = defaultValue;
  if (!started || !key) return value;
  esp_err_t err = getFn(h, key, &value);
  if (err) {
    ESP_LOGV(TAG, "%s fail: %s %s", fnName, key, esp_err_to_name(err));
    return defaultValue;  // nvs_get_* nie rusza wyjscia przy bledzie; dla pewnosci
  }
  return value;
}

int8_t Preferences::getChar(const char* key, const int8_t defaultValue) {
  return getScalar(_handle, _started, key, defaultValue, nvs_get_i8, "nvs_get_i8");
}
uint8_t Preferences::getUChar(const char* key, const uint8_t defaultValue) {
  return getScalar(_handle, _started, key, defaultValue, nvs_get_u8, "nvs_get_u8");
}
int16_t Preferences::getShort(const char* key, const int16_t defaultValue) {
  return getScalar(_handle, _started, key, defaultValue, nvs_get_i16, "nvs_get_i16");
}
uint16_t Preferences::getUShort(const char* key, const uint16_t defaultValue) {
  return getScalar(_handle, _started, key, defaultValue, nvs_get_u16, "nvs_get_u16");
}
int32_t Preferences::getInt(const char* key, const int32_t defaultValue) {
  return getScalar(_handle, _started, key, defaultValue, nvs_get_i32, "nvs_get_i32");
}
uint32_t Preferences::getUInt(const char* key, const uint32_t defaultValue) {
  return getScalar(_handle, _started, key, defaultValue, nvs_get_u32, "nvs_get_u32");
}
int32_t Preferences::getLong(const char* key, const int32_t defaultValue) { return getInt(key, defaultValue); }
uint32_t Preferences::getULong(const char* key, const uint32_t defaultValue) { return getUInt(key, defaultValue); }
int64_t Preferences::getLong64(const char* key, const int64_t defaultValue) {
  return getScalar(_handle, _started, key, defaultValue, nvs_get_i64, "nvs_get_i64");
}
uint64_t Preferences::getULong64(const char* key, const uint64_t defaultValue) {
  return getScalar(_handle, _started, key, defaultValue, nvs_get_u64, "nvs_get_u64");
}

float_t Preferences::getFloat(const char* key, const float_t defaultValue) {
  float_t value = defaultValue;
  getBytes(key, (void*)&value, sizeof(float_t));
  return value;
}
double_t Preferences::getDouble(const char* key, const double_t defaultValue) {
  double_t value = defaultValue;
  getBytes(key, (void*)&value, sizeof(double_t));
  return value;
}

bool Preferences::getBool(const char* key, const bool defaultValue) {
  return getUChar(key, defaultValue ? 1 : 0) == 1;
}

// Zwraca dlugosc Z terminatorem (jak nvs_get_str / Arduino); 0 przy bledzie
// lub gdy maxLen za maly.
size_t Preferences::getString(const char* key, char* value, const size_t maxLen) {
  size_t len = 0;
  if (!_started || !key || !value || !maxLen) return 0;
  esp_err_t err = nvs_get_str(_handle, key, NULL, &len);
  if (err) {
    ESP_LOGE(TAG, "nvs_get_str len fail: %s %s", key, esp_err_to_name(err));
    return 0;
  }
  if (len > maxLen) {
    ESP_LOGE(TAG, "not enough space in value: %lu < %lu", (unsigned long)maxLen, (unsigned long)len);
    return 0;
  }
  err = nvs_get_str(_handle, key, value, &len);
  if (err) {
    ESP_LOGE(TAG, "nvs_get_str fail: %s %s", key, esp_err_to_name(err));
    return 0;
  }
  return len;
}

// Roznica techniczna: bufor na stercie zamiast VLA na stosie (do 4000 B) —
// wynik identyczny, mniejsze ryzyko przepelnienia stosu zadania.
String Preferences::getString(const char* key, const String defaultValue) {
  size_t len = 0;
  if (!_started || !key) return String(defaultValue);
  esp_err_t err = nvs_get_str(_handle, key, NULL, &len);
  if (err) {
    // Arduino loguje to jako blad takze dla zwyklego "brak klucza".
    ESP_LOGE(TAG, "nvs_get_str len fail: %s %s", key, esp_err_to_name(err));
    return String(defaultValue);
  }
  std::vector<char> buf(len ? len : 1, '\0');
  err = nvs_get_str(_handle, key, buf.data(), &len);
  if (err) {
    ESP_LOGE(TAG, "nvs_get_str fail: %s %s", key, esp_err_to_name(err));
    return String(defaultValue);
  }
  return String(buf.data());
}

String Preferences::getString(const char* key, const char* defaultValue) {
  return getString(key, String(defaultValue));
}

std::string Preferences::getString(const char* key, const std::string& defaultValue) {
  String value = getString(key, defaultValue.c_str());
  return std::string(value.c_str());
}

size_t Preferences::getStringLength(const char* key) {
  size_t len = 0;
  if (!_started || !key) return 0;
  esp_err_t err = nvs_get_str(_handle, key, NULL, &len);
  if (err) {
    ESP_LOGE(TAG, "nvs_get_str len fail: %s %s", key, esp_err_to_name(err));
    return 0;
  }
  return len;
}

size_t Preferences::getBytesLength(const char* key) {
  size_t len = 0;
  if (!_started || !key) return 0;
  esp_err_t err = nvs_get_blob(_handle, key, NULL, &len);
  if (err) {
    ESP_LOGE(TAG, "nvs_get_blob len fail: %s %s", key, esp_err_to_name(err));
    return 0;
  }
  return len;
}

// Arduino: gdy blob dluzszy niz maxLen -> 0 (nic nie kopiuje); gdy !buf/!maxLen
// -> zwraca sama dlugosc.
size_t Preferences::getBytes(const char* key, void* buf, size_t maxLen) {
  size_t len = getBytesLength(key);
  if (!len || !buf || !maxLen) return len;
  if (len > maxLen) {
    ESP_LOGE(TAG, "not enough space in buffer: %lu < %lu", (unsigned long)maxLen, (unsigned long)len);
    return 0;
  }
  esp_err_t err = nvs_get_blob(_handle, key, buf, &len);
  if (err) {
    ESP_LOGE(TAG, "nvs_get_blob fail: %s %s", key, esp_err_to_name(err));
    return 0;
  }
  return len;
}

size_t Preferences::freeEntries() {
  nvs_stats_t nvs_stats;
  esp_err_t err = nvs_get_stats(NULL, &nvs_stats);
  if (err) {
    ESP_LOGE(TAG, "Failed to get nvs statistics");
    return 0;
  }
  return nvs_stats.free_entries;
}
