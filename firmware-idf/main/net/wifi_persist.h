#pragma once
// ========================================================================
// net/wifi_persist.h — NVS WiFi (lista sieci, BSSID/kanal), licencja, token, kod AI, panic key, DNS
// Zrodlo: src/wifi_persist.h  |  Grupa portu: G2
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include <cstdint>
#include "app/config.h"

#define _WP_NS        "kalkmate"   // przestrzen nazw NVS
#define _WP_SSID      "wifi_ssid"
#define _WP_PASS      "wifi_pass"
#define _WP_LIC       "license"
#define _WP_DEV_TOKEN "dev_token"  // unikalny token urzadzenia (64 znaki hex)

// Tozsamosc urzadzenia — osobny namespace, ktorego reset fabryczny NIE czysci
// (kontrakt K5). Trzyma dev_token oraz flage "unpair" (ustawiana przez reset
// fabryczny: przy nastepnej rejestracji serwer ma odpiac urzadzenie od konta).
#define _WP_ID_NS     "kalkid"
#define _WP_UNPAIR    "unpair"

// Lista zapamietanych sieci: n0_s/n0_p .. n7_s/n7_p + "netcnt".
#define _WP_MAX_NETS 8

// Diagnostyka laczenia (czytana przez solve_screen).

// (src/wifi_persist.h:72)
extern uint32_t _wifiBeginAt;

// (src/wifi_persist.h:73)
extern bool _wifiHintUsed;

// (src/wifi_persist.h:81)
extern volatile uint16_t _wifiDiscCount;

// (src/wifi_persist.h:84)
extern volatile bool _wifiHintStale;

// Wlacza tryb STA i ustawia moc nadawania (KALK_WIFI_TX_POWER). Wolac zamiast
// samego WiFi.mode(WIFI_STA) — kazde wylaczenie radia (WiFi.disconnect(true) /
// WIFI_OFF) przywraca domyslna moc, wiec ustawienie trzeba powtorzyc po
// kazdym ponownym wlaczeniu STA.
void wifiStaOnLimited();

void wifiInstallEventLog();

// Ostatni powod rozlaczenia (0 = brak) — do logow przy timeoucie laczenia.
uint8_t wifiLastDiscReason();

bool wifiJoinInProgress(uint32_t windowMs = 20000);

// STA + moc + WiFi.begin(ssid, pass) — chyba ze laczenie juz trwa.
void wifiConnectStart(const char* ssid, const char* pass);

// Odczytaj zapisane dane WiFi
// ssidBuf i passBuf musza miec odpowiedni rozmiar (min 33 i 64)
// Zwraca true jesli znaleziono zapisane dane
bool wifiLoadSaved(char* ssidBuf, int ssidSize, char* passBuf, int passSize);

uint8_t wifiSavedCount();

// Zwraca true gdy slot idx ma zapisana siec; wypelnia bufory (moga byc NULL).
bool wifiGetSavedNet(uint8_t idx, char* ssidBuf, int ssidSize, char* passBuf, int passSize);

// Dodaj/zaktualizuj siec — laduje na poczatek listy (idx 0). Duplikat SSID
// zostaje przesuniety na przod z nowym haslem. Ustawia tez primary.
void wifiAddNetwork(const char* ssid, const char* pass);

// Usun zapamietana siec o indeksie idx (przesuwa pozostale).
void wifiForgetNetwork(uint8_t idx);

// Jednorazowa migracja: jezeli lista pusta, a istnieje stara pojedyncza siec
// (_WP_SSID/_WP_PASS) — przenies ja do listy zapamietanych.
void wifiEnsureListSeeded();

// Zapisz klucz licencji do NVS
void wifiSaveLicense(const char* key);

// Odczytaj klucz licencji
void wifiLoadLicense(char* keyBuf, int keySize);

// === Unikalny token urzadzenia (przydzielany przez serwer przy rejestracji) ===
// Zapis zawsze do "kalkid" (przezywa reset fabryczny). Zwraca false przy
// bledzie NVS (logowane bez wartosci tokenu).
bool wifiSaveDeviceToken(const char* token);

// buf musi miec min. 65 bajtow (64 znaki hex + \0)
// Odczyt najpierw z "kalkid"; gdy pusto — fallback do starego miejsca
// ("kalkmate", firmware sprzed K5) i jednorazowa migracja do "kalkid".
// Stary klucz zostaje (inny kod moze go jeszcze czytac); po migracji odczyt
// i tak bierze "kalkid".
void wifiLoadDeviceToken(char* buf, int size);

// Flaga "unpair" (K5) — ustawiana przez reset fabryczny w "kalkid".
bool wifiFactoryUnpairPending();

// Kasuje flage "unpair" po potwierdzeniu przez serwer (HTTP 200).
bool wifiClearFactoryUnpair();

// === Kod odblokowujacy tryb AI ===
// Zwraca false przy bledzie NVS (logowane bez wartosci kodu).
bool saveAiCode(const char* code);

void loadAiCode(char* buf, int bufSize, const char* defaultCode);

// === Panic key (KalkKey jako uint8_t) ===
void savePanicKey(uint8_t key);

uint8_t loadPanicKey(uint8_t defaultKey);

void wifiSaveBssidChannel();

// Zapasowy serwer DNS (8.8.8.8) w DRUGIM slocie lwIP — serwer z DHCP (slot 0)
// zostaje bez zmian, a lwIP przechodzi na zapasowy sam, gdy pierwszy nie
// odpowiada. Wolac po kazdym udanym polaczeniu; tania i NIE dotyka DHCP.
//
// BYLO (commit 3385862, 2026-10-17): WiFi.config(0,0,0,8.8.8.8,1.1.1.1).
// W core 2.0.17 to NIE jest "tylko ustaw DNS" — set_esp_interface_ip() zatrzymuje
// klienta DHCP, zeruje IP (0.0.0.0) i startuje DHCP od nowa, a do tego ustawia
// _useStaticIp. Wolane tuz po WL_CONNECTED i tuz przed pierwszym HTTPS
// (_solEnsureWifi -> accountRegisterOnce) powodowalo okno bez adresu IP:
// DNS 13 s timeout, TCP connect -1, a gdy DHCP sie nie powtorzyl (hotspot
// iPhone) siec byla martwa do restartu mimo WL_CONNECTED.
void wifiApplyDnsFallback();

bool wifiEnsureDns(const char* host = KALKMATE_HOST, volatile bool* abortFlag = nullptr);

// WiFi.begin z hint BSSID+kanal gdy dostepny dla TEJ sieci — pomija skan,
// szybszy o 1-3s. Gdy hint jest z innej sieci (albo go brak), zwykly begin.
void wifiFastBegin(const char* ssid, const char* pass);
