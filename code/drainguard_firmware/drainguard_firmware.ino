/*
  DrainGuard AI - firmware
  - Measures distance 4 times per second (every 250 ms) and prints it for the laptop bridge:  D,23.4   (or  D,ERR)
  - The laptop replies with the dashboard's state:  S,0 normal  S,1 watch  S,2 warning  S,3 danger
    so the LEDs and buzzer always agree with the dashboard and its threshold settings.
  - If no state arrives for 8 s (laptop off), it falls back to the local bands below.
  - Buzzer: a steady tone while the state is DANGER, silent in every other state.
  Optional command from the PC:  M,1 mute buzzer   M,0 unmute

  LEDs: green = normal, yellow = watch, red = warning or danger.
  Pins: see CLAUDE.md. Serial 9600 baud. Close the Serial Monitor before running bridge.py.
*/
#include <LiquidCrystal.h>

const uint8_t PIN_TRIG = 9, PIN_ECHO = 10, PIN_BUZZER = 8;
const uint8_t PIN_RED = 13, PIN_YELLOW = 6, PIN_GREEN = 7;
LiquidCrystal lcd(12, 11, 5, 4, 3, 2);

// Fallback bands, as distance from the sensor to the water (cm).
// Set for: sensor 21 cm above the empty bottom, watch 7 / warning 10 / danger 13 cm of water.
const float FB_WATCH = 14.0, FB_WARN = 11.0, FB_DANGER = 8.0;

int remoteState = -1;                 // -1 = none yet
unsigned long remoteAt = 0;
bool muted = false;
char cmd[12];
uint8_t cmdLen = 0;

float readDistanceCm() {
  digitalWrite(PIN_TRIG, LOW);  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH); delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  unsigned long us = pulseIn(PIN_ECHO, HIGH, 30000UL);
  if (us == 0) return -1;
  return us * 0.0343f / 2.0f;
}

void handleCommand() {
  if (cmd[0] == 'S' && cmd[1] == ',' && cmd[2] >= '0' && cmd[2] <= '3') { remoteState = cmd[2] - '0'; remoteAt = millis(); }
  else if (cmd[0] == 'M' && cmd[1] == ',') muted = (cmd[2] == '1');
}

void pollSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') { cmd[cmdLen] = 0; if (cmdLen >= 3) handleCommand(); cmdLen = 0; }
    else if (c != '\r' && cmdLen < sizeof(cmd) - 1) cmd[cmdLen++] = c;
  }
}

void setup() {
  Serial.begin(9600);
  pinMode(PIN_TRIG, OUTPUT); pinMode(PIN_ECHO, INPUT); pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_RED, OUTPUT); pinMode(PIN_YELLOW, OUTPUT); pinMode(PIN_GREEN, OUTPUT);
  lcd.begin(16, 2);
  lcd.print(F("DrainGuard AI"));
  lcd.setCursor(0, 1); lcd.print(F("Starting..."));
  delay(1200);
}

const unsigned long CYCLE_MS = 250;          // one reading every 250 ms (4 per second)
unsigned long nextCycle = 0;

void showLine(uint8_t row, const char* text) {   // overwrite a full 16-char line: no clear(), no flicker
  char buf[17];
  snprintf(buf, sizeof(buf), "%-16s", text);
  lcd.setCursor(0, row);
  lcd.print(buf);
}

void loop() {
  nextCycle = millis() + CYCLE_MS;

  // median of 3 quick pings removes single-ping glitches (~70 ms)
  float a = readDistanceCm(); delay(15);
  float b = readDistanceCm(); delay(15);
  float c = readDistanceCm();
  float d;
  if (a < 0 && b < 0 && c < 0) d = -1;
  else {
    float v[3] = {a, b, c};
    for (int i = 0; i < 3; i++) for (int j = i + 1; j < 3; j++) if (v[j] < v[i]) { float t = v[i]; v[i] = v[j]; v[j] = t; }
    d = v[1] < 0 ? (v[2] < 0 ? -1 : v[2]) : v[1];
  }

  if (d < 0) Serial.println(F("D,ERR")); else { Serial.print(F("D,")); Serial.println(d, 1); }
  pollSerial();

  // state: dashboard first, local bands as fallback
  int state;
  bool fromPc = remoteState >= 0 && (millis() - remoteAt) < 8000UL;
  if (fromPc) state = remoteState;
  else if (d < 0) state = -1;
  else state = d > FB_WATCH ? 0 : d > FB_WARN ? 1 : d > FB_DANGER ? 2 : 3;

  static const char* NAMES[] = {"NORMAL", "WATCH", "WARNING", "DANGER"};
  char l0[17], l1[17], num[10];
  if (d < 0) snprintf(l0, sizeof(l0), "Dist: no echo");
  else { dtostrf(d, 0, 1, num); snprintf(l0, sizeof(l0), "Dist: %s cm", num); }
  if (state >= 0) snprintf(l1, sizeof(l1), "%s %s", NAMES[state], fromPc ? "(PC)" : "(local)");
  else snprintf(l1, sizeof(l1), "check sensor");
  showLine(0, l0);
  showLine(1, l1);

  digitalWrite(PIN_GREEN,  state == 0);
  digitalWrite(PIN_YELLOW, state == 1);
  digitalWrite(PIN_RED,    state >= 2);

  // Steady tone for as long as the state is DANGER; silent otherwise (or when muted with M,1).
  digitalWrite(PIN_BUZZER, (state == 3 && !muted) ? HIGH : LOW);

  while ((long)(millis() - nextCycle) < 0) pollSerial();   // wait out the rest of the 250 ms, still listening
}
