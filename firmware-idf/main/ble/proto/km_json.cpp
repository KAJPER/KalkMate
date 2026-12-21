// ble/proto/km_json.cpp — parser/generator JSON bez alokacji (rozdz. 8).
#include "ble/proto/km_json.h"

#include <cstdio>
#include <cstring>

namespace km {

// =====================================================================
// Parser
// =====================================================================
JsonDoc::Err JsonDoc::parse(char* text, size_t len, int maxDepth) {
    used_ = 0;
    err_ = Err::Ok;
    maxDepth_ = maxDepth;
    p_ = text;
    end_ = text + len;
    skipWs();
    if (p_ >= end_) return Err::Empty;
    const int r = parseValue(0);
    if (r < 0) { used_ = 0; return err_ == Err::Ok ? Err::Syntax : err_; }
    skipWs();
    if (p_ != end_) { used_ = 0; return Err::Syntax; }
    return Err::Ok;
}

void JsonDoc::skipWs() {
    while (p_ < end_ && (*p_ == ' ' || *p_ == '\t' || *p_ == '\n' || *p_ == '\r')) p_++;
}

int JsonDoc::newNode() {
    if (used_ >= cap_) { err_ = Err::TooMany; return -1; }
    nodes_[used_] = JNode();
    return (int)used_++;
}

namespace {

int hexVal(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

// Zapis kodu Unicode jako UTF-8. Zwraca liczbe bajtow.
size_t putUtf8(char* o, uint32_t cp) {
    if (cp < 0x80) { o[0] = (char)cp; return 1; }
    if (cp < 0x800) { o[0] = (char)(0xC0 | (cp >> 6)); o[1] = (char)(0x80 | (cp & 0x3F)); return 2; }
    if (cp < 0x10000) {
        o[0] = (char)(0xE0 | (cp >> 12)); o[1] = (char)(0x80 | ((cp >> 6) & 0x3F)); o[2] = (char)(0x80 | (cp & 0x3F));
        return 3;
    }
    o[0] = (char)(0xF0 | (cp >> 18)); o[1] = (char)(0x80 | ((cp >> 12) & 0x3F));
    o[2] = (char)(0x80 | ((cp >> 6) & 0x3F)); o[3] = (char)(0x80 | (cp & 0x3F));
    return 4;
}

// Dlugosc poprawnej sekwencji UTF-8 zaczynajacej sie od p (max n B), 0 = niepoprawna.
size_t utf8SeqLen(const uint8_t* p, size_t n) {
    const uint8_t c = p[0];
    if (c < 0x80) return 1;
    size_t L;
    uint32_t cp;
    if ((c & 0xE0) == 0xC0) { L = 2; cp = c & 0x1F; }
    else if ((c & 0xF0) == 0xE0) { L = 3; cp = c & 0x0F; }
    else if ((c & 0xF8) == 0xF0) { L = 4; cp = c & 0x07; }
    else return 0;
    if (L > n) return 0;
    for (size_t k = 1; k < L; k++) {
        if ((p[k] & 0xC0) != 0x80) return 0;
        cp = (cp << 6) | (p[k] & 0x3F);
    }
    if ((L == 2 && cp < 0x80) || (L == 3 && cp < 0x800) || (L == 4 && cp < 0x10000)) return 0;   // overlong
    if (cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) return 0;
    return L;
}

}  // namespace

bool JsonDoc::parseString(const char*& out, uint32_t& outLen) {
    // p_ na '"'. Dekodowanie w miejscu: wynik nie dluzszy niz zrodlo.
    p_++;
    char* w = p_;
    char* start = p_;
    while (p_ < end_) {
        const uint8_t c = (uint8_t)*p_;
        if (c == '"') {
            p_++;
            *w = '\0';   // w <= pozycja cudzyslowu, ktory juz przeczytalismy
            out = start;
            outLen = (uint32_t)(w - start);
            return true;
        }
        if (c < 0x20) { err_ = Err::Syntax; return false; }
        if (c == '\\') {
            if (p_ + 1 >= end_) { err_ = Err::Syntax; return false; }
            const char e = p_[1];
            p_ += 2;
            switch (e) {
                case '"': *w++ = '"'; break;
                case '\\': *w++ = '\\'; break;
                case '/': *w++ = '/'; break;
                case 'b': *w++ = '\b'; break;
                case 'f': *w++ = '\f'; break;
                case 'n': *w++ = '\n'; break;
                case 'r': *w++ = '\r'; break;
                case 't': *w++ = '\t'; break;
                case 'u': {
                    auto rd4 = [&](uint32_t& v) -> bool {
                        if (end_ - p_ < 4) return false;
                        v = 0;
                        for (int k = 0; k < 4; k++) {
                            const int h = hexVal(p_[k]);
                            if (h < 0) return false;
                            v = (v << 4) | (uint32_t)h;
                        }
                        p_ += 4;
                        return true;
                    };
                    uint32_t cp;
                    if (!rd4(cp)) { err_ = Err::Syntax; return false; }
                    if (cp >= 0xD800 && cp <= 0xDBFF) {
                        uint32_t lo;
                        if (end_ - p_ < 6 || p_[0] != '\\' || p_[1] != 'u') { err_ = Err::Utf8; return false; }
                        p_ += 2;
                        if (!rd4(lo) || lo < 0xDC00 || lo > 0xDFFF) { err_ = Err::Utf8; return false; }
                        cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00);
                    } else if (cp >= 0xDC00 && cp <= 0xDFFF) {
                        err_ = Err::Utf8;
                        return false;
                    }
                    if (cp == 0) { err_ = Err::Utf8; return false; }   // NUL w napisie niedozwolony
                    // \uXXXX = 6 B zrodla >= 3 B UTF-8; para = 12 B >= 4 B — zapis nie wyprzedza odczytu.
                    w += putUtf8(w, cp);
                    break;
                }
                default: err_ = Err::Syntax; return false;
            }
            continue;
        }
        const size_t L = utf8SeqLen((const uint8_t*)p_, (size_t)(end_ - p_));
        if (L == 0) { err_ = Err::Utf8; return false; }
        for (size_t k = 0; k < L; k++) *w++ = *p_++;
    }
    err_ = Err::Syntax;
    return false;
}

int JsonDoc::parseValue(int depth) {
    skipWs();
    if (p_ >= end_) return -1;
    const int idx = newNode();
    if (idx < 0) return -1;
    const char c = *p_;
    if (c == '{' || c == '[') {
        const bool obj = (c == '{');
        if (depth + 1 > maxDepth_) { err_ = Err::Depth; return -1; }
        nodes_[idx].type = obj ? JType::Obj : JType::Arr;
        p_++;
        skipWs();
        const char close = obj ? '}' : ']';
        if (p_ < end_ && *p_ == close) { p_++; return idx; }
        int prev = -1;
        for (;;) {
            skipWs();
            const char* key = nullptr;
            if (obj) {
                uint32_t kl;
                if (p_ >= end_ || *p_ != '"' || !parseString(key, kl)) { if (err_ == Err::Ok) err_ = Err::Syntax; return -1; }
                skipWs();
                if (p_ >= end_ || *p_ != ':') { err_ = Err::Syntax; return -1; }
                p_++;
            }
            const int ch = parseValue(depth + 1);
            if (ch < 0) return -1;
            nodes_[ch].key = key;
            if (prev < 0) nodes_[idx].child = (uint16_t)ch;
            else nodes_[prev].next = (uint16_t)ch;
            prev = ch;
            nodes_[idx].count++;
            skipWs();
            if (p_ >= end_) { err_ = Err::Syntax; return -1; }
            if (*p_ == ',') { p_++; continue; }
            if (*p_ == close) { p_++; return idx; }
            err_ = Err::Syntax;
            return -1;
        }
    }
    if (c == '"') {
        const char* s;
        uint32_t sl;
        if (!parseString(s, sl)) return -1;
        nodes_[idx].type = JType::Str;
        nodes_[idx].str = s;
        nodes_[idx].strLen = sl;
        return idx;
    }
    auto lit = [&](const char* w) -> bool {
        const size_t n = strlen(w);
        if ((size_t)(end_ - p_) < n || memcmp(p_, w, n) != 0) return false;
        p_ += n;
        return true;
    };
    if (c == 't' && lit("true")) { nodes_[idx].type = JType::Bool; nodes_[idx].b = true; return idx; }
    if (c == 'f' && lit("false")) { nodes_[idx].type = JType::Bool; nodes_[idx].b = false; return idx; }
    if (c == 'n' && lit("null")) { nodes_[idx].type = JType::Null; return idx; }
    if (c == '-' || (c >= '0' && c <= '9')) {
        bool neg = false;
        if (*p_ == '-') { neg = true; p_++; }
        if (p_ >= end_ || *p_ < '0' || *p_ > '9') { err_ = Err::Syntax; return -1; }
        if (*p_ == '0' && p_ + 1 < end_ && p_[1] >= '0' && p_[1] <= '9') { err_ = Err::Syntax; return -1; }
        uint64_t v = 0;
        bool overflow = false;
        while (p_ < end_ && *p_ >= '0' && *p_ <= '9') {
            const uint64_t d = (uint64_t)(*p_ - '0');
            if (v > (UINT64_C(0x7FFFFFFFFFFFFFFF) - d) / 10) overflow = true;
            else v = v * 10 + d;
            p_++;
        }
        bool isInt = !overflow;
        if (p_ < end_ && *p_ == '.') {
            isInt = false;
            p_++;
            if (p_ >= end_ || *p_ < '0' || *p_ > '9') { err_ = Err::Syntax; return -1; }
            while (p_ < end_ && *p_ >= '0' && *p_ <= '9') p_++;
        }
        if (p_ < end_ && (*p_ == 'e' || *p_ == 'E')) {
            isInt = false;
            p_++;
            if (p_ < end_ && (*p_ == '+' || *p_ == '-')) p_++;
            if (p_ >= end_ || *p_ < '0' || *p_ > '9') { err_ = Err::Syntax; return -1; }
            while (p_ < end_ && *p_ >= '0' && *p_ <= '9') p_++;
        }
        nodes_[idx].type = isInt ? JType::Int : JType::Num;
        nodes_[idx].i = isInt ? (neg ? -(int64_t)v : (int64_t)v) : 0;
        return idx;
    }
    err_ = Err::Syntax;
    return -1;
}

const JNode* JsonDoc::get(const JNode* obj, const char* key) const {
    if (!obj || obj->type != JType::Obj) return nullptr;
    for (const JNode* n = first(obj); n; n = next(n)) {
        if (n->key && strcmp(n->key, key) == 0) return n;
    }
    return nullptr;
}

bool JsonDoc::has(const char* key, const JNode* obj) const {
    return get(obj ? obj : root(), key) != nullptr;
}

bool JsonDoc::getStr(const char* key, const char*& out, size_t* len, const JNode* obj) const {
    const JNode* n = get(obj ? obj : root(), key);
    if (!n || n->type != JType::Str) return false;
    out = n->str;
    if (len) *len = n->strLen;
    return true;
}

bool JsonDoc::getInt(const char* key, int64_t& out, const JNode* obj) const {
    const JNode* n = get(obj ? obj : root(), key);
    if (!n || n->type != JType::Int) return false;
    out = n->i;
    return true;
}

bool JsonDoc::getBool(const char* key, bool& out, const JNode* obj) const {
    const JNode* n = get(obj ? obj : root(), key);
    if (!n || n->type != JType::Bool) return false;
    out = n->b;
    return true;
}

// =====================================================================
// Generator
// =====================================================================
JsonWriter::JsonWriter(char* buf, size_t cap) : buf_(buf), cap_(cap) {
    if (cap_ == 0) ok_ = false;
    else buf_[0] = '\0';
}

void JsonWriter::put(char c) {
    if (!ok_) return;
    if (len_ + 1 >= cap_) { ok_ = false; return; }
    buf_[len_++] = c;
    buf_[len_] = '\0';
}

void JsonWriter::putRaw(const char* s, size_t n) {
    if (!ok_) return;
    if (len_ + n >= cap_) { ok_ = false; return; }
    memcpy(buf_ + len_, s, n);
    len_ += n;
    buf_[len_] = '\0';
}

void JsonWriter::putEscaped(const char* s, size_t n) {
    put('"');
    size_t i = 0;
    while (i < n && ok_) {
        const uint8_t c = (uint8_t)s[i];
        if (c == '"' || c == '\\') { put('\\'); put((char)c); i++; continue; }
        if (c < 0x20) {
            switch (c) {
                case '\n': putRaw("\\n", 2); break;
                case '\r': putRaw("\\r", 2); break;
                case '\t': putRaw("\\t", 2); break;
                default: {
                    char e[8];
                    snprintf(e, sizeof(e), "\\u%04x", (unsigned)c);
                    putRaw(e, 6);
                }
            }
            i++;
            continue;
        }
        if (c < 0x80) { put((char)c); i++; continue; }
        const size_t L = utf8SeqLen((const uint8_t*)s + i, n - i);
        if (L == 0) { putRaw("\xEF\xBF\xBD", 3); i++; continue; }   // U+FFFD
        putRaw(s + i, L);
        i += L;
    }
    put('"');
}

void JsonWriter::sep() {
    if (afterKey_) { afterKey_ = false; return; }
    if (depth_ > 0 && depth_ < (int)sizeof(needComma_)) {
        if (needComma_[depth_]) put(',');
        needComma_[depth_] = true;
    }
}

JsonWriter& JsonWriter::beginObj() {
    sep();
    put('{');
    if (depth_ + 1 >= (int)sizeof(needComma_)) { ok_ = false; return *this; }
    needComma_[++depth_] = false;
    return *this;
}

JsonWriter& JsonWriter::endObj() {
    put('}');
    if (depth_ > 0) depth_--;
    return *this;
}

JsonWriter& JsonWriter::beginArr() {
    sep();
    put('[');
    if (depth_ + 1 >= (int)sizeof(needComma_)) { ok_ = false; return *this; }
    needComma_[++depth_] = false;
    return *this;
}

JsonWriter& JsonWriter::endArr() {
    put(']');
    if (depth_ > 0) depth_--;
    return *this;
}

JsonWriter& JsonWriter::key(const char* k) {
    sep();
    putEscaped(k, strlen(k));
    put(':');
    afterKey_ = true;
    return *this;
}

JsonWriter& JsonWriter::str(const char* s) {
    sep();
    if (!s) s = "";
    putEscaped(s, strlen(s));
    return *this;
}

JsonWriter& JsonWriter::strn(const char* s, size_t n) {
    sep();
    putEscaped(s ? s : "", s ? n : 0);
    return *this;
}

JsonWriter& JsonWriter::i64(int64_t v) {
    sep();
    char t[24];
    const int n = snprintf(t, sizeof(t), "%lld", (long long)v);
    if (n > 0) putRaw(t, (size_t)n);
    return *this;
}

JsonWriter& JsonWriter::boolean(bool v) {
    sep();
    if (v) putRaw("true", 4);
    else putRaw("false", 5);
    return *this;
}

JsonWriter& JsonWriter::null() {
    sep();
    putRaw("null", 4);
    return *this;
}

}  // namespace km
