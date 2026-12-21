#pragma once
// ========================================================================
// hw/battery.h — pomiar baterii (MAX17048 / dzielnik ADC), CHRG, VBUS
// Zrodlo: src/battery.h  |  Grupa portu: G1
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include <cstdint>

// Progi napiec (mV)
#define BATTERY_VMAX_MV      4200    // 100% - LiPo pelna
#define BATTERY_VMIN_MV      3000    // 0% - DW01A obetnie ponizej 2.7V
#define BATTERY_SHUTDOWN_MV  3200    // watchdog safe-shutdown — za niskie na boost+WiFi
#define BATTERY_CRITICAL_MV  3100    // ponizej shutdown, rezerwa DW01A
#define BATTERY_LOW_MV       3400    // ostrzezenie low battery (~10%)
#define BATTERY_PRESENT_MV   500     // ponizej = brak baterii / nieznany odczyt (USB-only)

// Wykrywa MAX17048 i wybiera zrodlo pomiaru. Bezpieczne do wielokrotnego
// wolania: gdy gauge juz wykryty, nic nie robi; w przeciwnym razie sonduje
// ponownie (np. drugie wolanie po inputBegin(), gdy magistrala na pewno
// stoi). Zwraca true = pomiar z MAX17048, false = ADC na GPIO3.
bool batteryInit();

const char* batterySourceName();

// Cached read — szybkie, zwraca wartosc z bufora jezeli odswiezana w ostatnich 5s.
// 0 = nieznane (brak baterii / nieudany odczyt) — watchdog w main.cpp to ignoruje.
uint16_t batteryReadMillivolts();

// Wariant A: procent prosto z fuel gauge (ModelGauge uwzglednia obciazenie).
// Wariant B: krzywa rozladowania LiPo (typowa, nieliniowa — napiecie spada
// szybciej przy koncu).
uint8_t batteryReadPercent();

bool batteryIsLow();

bool batteryIsAvailable();

// ---------------------------------------------------------------------
// Wariant A: status ladowania wprost z pinow (bez zgadywania).
//   CHRG (GPIO3)       LOW  = MCP73831 laduje
//   VBUS_SENSE (GPIO38) HIGH = USB wpiete
//   USB wpiete + CHRG HIGH = naladowana; USB brak = zasilanie z baterii.
// ---------------------------------------------------------------------
bool batteryIsUsbPresent();

bool batteryIsCharging();

// Tylko wariant A (wymaga VBUS_SENSE) — w wariancie B zawsze false.
bool batteryIsChargeComplete();

// Wolac czesto (power.h: powerCheckSleep). Wariant B zbiera probki do
// detekcji ladowania tylko gdy ktos wola batteryIsCharging() — bez tego
// okno 60 s bylo puste/nieaktualne i ekran baterii pokazywal stary stan.
// Tani no-op, dopoki nie minie 12 s od ostatniej probki.
void batteryTick();
