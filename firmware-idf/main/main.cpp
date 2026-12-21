#include "kalk/core.h"
extern "C" void app_main(void) {
  Serial.begin(115200);
  String s = String("KalkMate IDF ") + 42;
  Serial.println(s);
  Serial.printf("heap=%lu\n", (unsigned long)ESP.getFreeHeap());
}
