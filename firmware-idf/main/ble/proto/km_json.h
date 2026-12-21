#pragma once
// ========================================================================
// ble/proto/km_json.h — maly parser i generator JSON dla komend BLE
// (rozdz. 8). Wlasny zamiast cJSON, zeby dzialal identycznie na hoscie
// (testy) i na ESP32: zero alokacji (wezly i bufor podaje wolajacy),
// limit zaglebienia (8.2: maks. 4 -> E_BAD_REQ), tylko liczby calkowite
// sa „int" (ulamki rozpoznawane, ale getInt je odrzuca), napisy UTF-8
// dekodowane w miejscu (\uXXXX + pary surogatow), wynik zakonczony NUL.
// ========================================================================
#include <cstddef>
#include <cstdint>

namespace km {

enum class JType : uint8_t { Null, Bool, Int, Num, Str, Arr, Obj };

struct JNode {
    JType type = JType::Null;
    uint16_t next = 0xFFFF;    // nastepny brat
    uint16_t child = 0xFFFF;   // pierwsze dziecko (Arr/Obj)
    uint16_t count = 0;        // liczba dzieci (Arr/Obj)
    const char* key = nullptr; // nazwa pola (w obiekcie), NUL-terminowana
    const char* str = nullptr; // napis (Str), NUL-terminowany
    uint32_t strLen = 0;       // dlugosc napisu w bajtach UTF-8
    int64_t i = 0;             // Int
    bool b = false;            // Bool
};

class JsonDoc {
 public:
    static constexpr uint16_t kNone = 0xFFFF;
    enum class Err : uint8_t { Ok, Empty, Syntax, Depth, TooMany, Utf8 };

    void init(JNode* nodes, size_t cap) { nodes_ = nodes; cap_ = cap > kNone ? kNone : cap; used_ = 0; }
    // Parsuje text (modyfikuje go: dekodowanie napisow w miejscu).
    // maxDepth: zaglebienie kontenerow (obiekt glowny = 1).
    Err parse(char* text, size_t len, int maxDepth = 4);

    const JNode* root() const { return used_ ? &nodes_[0] : nullptr; }
    const JNode* get(const JNode* obj, const char* key) const;
    const JNode* first(const JNode* n) const { return n && n->child != kNone ? &nodes_[n->child] : nullptr; }
    const JNode* next(const JNode* n) const { return n && n->next != kNone ? &nodes_[n->next] : nullptr; }

    // Wygodne gettery na polach obiektu glownego (albo podanego).
    bool has(const char* key, const JNode* obj = nullptr) const;
    bool getStr(const char* key, const char*& out, size_t* len = nullptr, const JNode* obj = nullptr) const;
    bool getInt(const char* key, int64_t& out, const JNode* obj = nullptr) const;
    bool getBool(const char* key, bool& out, const JNode* obj = nullptr) const;

 private:
    int parseValue(int depth);
    int newNode();
    void skipWs();
    bool parseString(const char*& out, uint32_t& outLen);
    JNode* nodes_ = nullptr;
    size_t cap_ = 0;
    size_t used_ = 0;
    char* p_ = nullptr;
    char* end_ = nullptr;
    int maxDepth_ = 4;
    Err err_ = Err::Ok;
};

// Generator kompaktowego JSON (bez spacji). Napisy: surowy UTF-8, escapowane
// tylko " \ i znaki sterujace; niepoprawny UTF-8 -> U+FFFD (telefony
// odrzucaja niepoprawny UTF-8). Przepelnienie bufora -> ok() == false.
class JsonWriter {
 public:
    JsonWriter(char* buf, size_t cap);
    JsonWriter& beginObj();
    JsonWriter& endObj();
    JsonWriter& beginArr();
    JsonWriter& endArr();
    JsonWriter& key(const char* k);
    JsonWriter& str(const char* s);
    JsonWriter& strn(const char* s, size_t n);
    JsonWriter& i64(int64_t v);
    JsonWriter& boolean(bool v);
    JsonWriter& null();
    // pole + wartosc
    JsonWriter& kv(const char* k, const char* v) { return key(k).str(v); }
    JsonWriter& kvInt(const char* k, int64_t v) { return key(k).i64(v); }
    JsonWriter& kvBool(const char* k, bool v) { return key(k).boolean(v); }

    bool ok() const { return ok_; }
    size_t len() const { return len_; }
    const char* c_str() const { return buf_; }

 private:
    void sep();
    void put(char c);
    void putRaw(const char* s, size_t n);
    void putEscaped(const char* s, size_t n);
    char* buf_;
    size_t cap_;
    size_t len_ = 0;
    bool ok_ = true;
    int depth_ = 0;
    bool needComma_[12] = {};
    bool afterKey_ = false;
};

}  // namespace km
