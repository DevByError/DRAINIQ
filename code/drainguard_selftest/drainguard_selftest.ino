/*
  DrainGuard AI - hardware self-test
  Checks that every part on the breadboard is present and working.
  Open Serial Monitor at 9600 baud. Results also show on the LCD.

  Pins (see CLAUDE.md):
    LCD  RS=D12 E=D11 D4=D5 D5=D4 D6=D3 D7=D2
    HC-SR04  TRIG=D9 ECHO=D10
    Buzzer D8   LEDs: red D13, yellow D6, green D7
*/
#include <LiquidCrystal.h>

const uint8_t PIN_TRIG = 9, PIN_ECHO = 10, PIN_BUZZER = 8;
const uint8_t PIN_RED = 13, PIN_YELLOW = 6, PIN_GREEN = 7;
LiquidCrystal lcd(12, 11, 5, 4, 3, 2);

// Returns distance in cm, or -1 when no echo came back (sensor missing / wires wrong).
float readDistanceCm() {
  digitalWrite(PIN_TRIG, LOW);  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH); delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  unsigned long us = pulseIn(PIN_ECHO, HIGH, 30000UL);  // 30 ms timeout = ~5 m
  if (us == 0) return -1;
  return us * 0.0343f / 2.0f;
}

void show(const char* l1, const char* l2) {
  lcd.clear(); lcd.setCursor(0, 0); lcd.print(l1);
  lcd.setCursor(0, 1); lcd.print(l2);
}

void blinkLed(uint8_t pin, const char* name) {
  Serial.print(F("LED ")); Serial.print(name); Serial.println(F(" ON  <- look at it"));
  char buf[17]; snprintf(buf, sizeof(buf), "LED %s", name);
  show("LED test", buf);
  digitalWrite(pin, HIGH); delay(900); digitalWrite(pin, LOW); delay(200);
}

void setup() {
  Serial.begin(9600);
  pinMode(PIN_TRIG, OUTPUT); pinMode(PIN_ECHO, INPUT); pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_RED, OUTPUT); pinMode(PIN_YELLOW, OUTPUT); pinMode(PIN_GREEN, OUTPUT);

  Serial.println(F("=== DrainGuard self-test ==="));

  // 1) LCD - if you can read this, RS/E/D4-D7/power/contrast are all fine.
  lcd.begin(16, 2);
  show("DrainGuard AI", "Self-test start");
  Serial.println(F("[1] LCD: text sent. If the screen is blank or shows blocks, turn the pot / check LCD wires."));
  delay(1500);

  // 2) LEDs
  Serial.println(F("[2] LEDs: each should light in turn (red, yellow, green)."));
  blinkLed(PIN_RED, "RED");
  blinkLed(PIN_YELLOW, "YELLOW");
  blinkLed(PIN_GREEN, "GREEN");

  // 3) Buzzer
  Serial.println(F("[3] Buzzer: you should hear 2 beeps."));
  show("Buzzer test", "2 beeps");
  for (int i = 0; i < 2; i++) { digitalWrite(PIN_BUZZER, HIGH); delay(250); digitalWrite(PIN_BUZZER, LOW); delay(250); }

  // 4) Ultrasonic sensor - the only part the Arduino can verify by itself.
  show("Sensor test", "wave your hand");
  Serial.println(F("[4] HC-SR04: reading 10 times, keep a hand ~10-30 cm in front."));
  delay(1500);
  int good = 0; float sum = 0;
  for (int i = 0; i < 10; i++) {
    float d = readDistanceCm();
    if (d > 0) { good++; sum += d; }
    Serial.print(F("   reading ")); Serial.print(i + 1); Serial.print(F(": "));
    if (d < 0) Serial.println(F("no echo")); else { Serial.print(d, 1); Serial.println(F(" cm")); }
    delay(150);
  }

  // Summary
  Serial.println(F("=== RESULT ==="));
  if (good == 0) {
    Serial.println(F("SENSOR: FAIL - no echo. Check VCC e8, TRIG e7 (D9), ECHO e6 (D10), GND e5."));
    show("SENSOR: FAIL", "check e5-e8");
    digitalWrite(PIN_RED, HIGH);
  } else {
    Serial.print(F("SENSOR: OK (")); Serial.print(good); Serial.print(F("/10, avg "));
    Serial.print(sum / good, 1); Serial.println(F(" cm)"));
    char buf[17]; snprintf(buf, sizeof(buf), "OK %d/10 %dcm", good, (int)(sum / good));
    show("SENSOR:", buf);
    digitalWrite(PIN_GREEN, HIGH);
  }
  Serial.println(F("LCD/LEDs/Buzzer/Pot: confirmed by you (you saw/heard them)."));
  Serial.println(F("Live distance mode starts in 3 s."));
  delay(3000);
  digitalWrite(PIN_RED, LOW); digitalWrite(PIN_GREEN, LOW);
}

// Live mode: distance on the LCD, LED colour by distance, buzzer when very close.
void loop() {
  float d = readDistanceCm();
  lcd.clear(); lcd.setCursor(0, 0); lcd.print(F("Distance:"));
  lcd.setCursor(0, 1);
  if (d < 0) lcd.print(F("no echo"));
  else { lcd.print(d, 1); lcd.print(F(" cm")); }

  digitalWrite(PIN_GREEN,  d > 20);
  digitalWrite(PIN_YELLOW, d > 10 && d <= 20);
  digitalWrite(PIN_RED,    d > 0 && d <= 10);
  digitalWrite(PIN_BUZZER, d > 0 && d <= 5);
  delay(250);
}
