#pragma once
// ========================================================================
// net/server_select.h — wybor najszybszego serwera solve
// Zrodlo: src/server_select.h  |  Grupa portu: G2
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================

// Mierzy wszystkie serwery, jesli dawno (albo nigdy) nie mierzono.
// Wolac z taska sieciowego (blokuje do ~kilku sekund przy niedostepnym hoscie).
void serverRefreshIfStale(volatile bool* abortFlag = nullptr);

// Indeks serwera do uzycia teraz (posrednik w karze -> glowny).
int serverSolveIndex();

const char* serverHost(int idx);

// Posrednik nie odpowiedzial — pomijaj go przez jakis czas i zmierz od nowa
// po karze (moze to byla chwilowa awaria albo kalkulator zmienil siec).
void serverMarkFailed(int idx);
