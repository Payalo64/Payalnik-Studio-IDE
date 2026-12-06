// Host harness for the live-debugging firmware: compiles the generated sketch against a fake
// Arduino core and serial port, replays host frames at given milliseconds and writes everything the
// "board" sent to out.bin plus pin levels to levels.txt. Driven by scripts/debug-host-check.cjs.
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <math.h>
#include <deque>
#include <vector>
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
static uint32_t t_ms=0; static int level[64]; static int pwmv[64];
uint32_t millis(){return t_ms;}
int digitalRead(int p){return p==2?(t_ms>=100):0;}
void digitalWrite(int p,int v){level[p]=v;}
void pinMode(int,int){}
int analogRead(int){return 512;}
void analogWrite(int p,int v){pwmv[p]=v;}
template<class T,class L,class H> T constrain(T x,L l,H h){return x<l?l:(x>h?h:x);}
template<class A,class B> auto min(A a,B b)->decltype(a+b){return a<b?a:b;}
struct FakeSerial{ std::deque<uint8_t> in; std::vector<uint8_t> out; int room=64;
 void begin(long){} int available(){return (int)in.size();} int read(){int b=in.front();in.pop_front();return b;}
 size_t write(uint8_t b){out.push_back(b);room--;return 1;} int availableForWrite(){return room;} } Serial;
#include MAIN_CPP
#include SCHED_H
int main(){ setup(); size_t k=0; FILE*f=fopen(OUT_DIR "/out.bin","wb"); FILE*lv=fopen(OUT_DIR "/levels.txt","w");
 for(t_ms=0;t_ms<1000;t_ms++){ while(k<sizeof(SCHED)/sizeof(SCHED[0])&&SCHED[k].t==t_ms){for(int i=0;i<SCHED[k].n;i++)Serial.in.push_back(SCHED[k].b[i]);k++;}
  // 115200 baud drains about 11.5 bytes per ms: free the 64-byte TX buffer every 6 ms.
  Serial.room=(t_ms%6==0)?64:0;
  loop(); if(t_ms%50==0)fprintf(lv,"%u %d %d\n",t_ms,level[9],pwmv[10]); }
 fwrite(Serial.out.data(),1,Serial.out.size(),f); fclose(f); fclose(lv); printf("bytes %zu\n",Serial.out.size()); }
