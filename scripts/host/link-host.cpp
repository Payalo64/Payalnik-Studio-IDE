// Host harness for the UART link between boards: compiles two generated sketches (A and B) against a
// fake Arduino core in separate namespaces, joins A's TX pin to B's RX pin and back through byte
// queues, runs both for 2 s of simulated time and logs what each board receives. Line noise and a
// frame with a bad CRC are injected on the A→B wire. Driven by scripts/link-host-check.cjs.
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <math.h>
#include <deque>
#include <map>
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
static uint32_t t_ms=0;
uint32_t millis(){return t_ms;}
int digitalRead(int p){return p==2?((t_ms/100)%2):0;}
void digitalWrite(int,int){}
void pinMode(int,int){}
int analogRead(int){return 0;}
void analogWrite(int,int){}
template<class T,class L,class H> T constrain(T x,L l,H h){return x<l?l:(x>h?h:x);}
static std::map<int,std::deque<uint8_t>> wire;  // keyed by the TX pin that drives it
static int stopA=0;                              // A's transmitter goes silent from this time (ms)
struct SoftwareSerial{ int rx,tx; bool silent=false; SoftwareSerial(int r,int t):rx(r),tx(t){}
 void begin(long){} int available(){return (int)wire[rx].size();} int read(){int b=wire[rx].front();wire[rx].pop_front();return b;}
 size_t write(const uint8_t*b,size_t n){if(!silent)for(size_t i=0;i<n;i++)wire[tx].push_back(b[i]);return n;} };
struct FakeSerial{ void begin(long){} int available(){return 0;} int read(){return -1;} size_t write(uint8_t){return 1;} int availableForWrite(){return 64;} } Serial;
void probe_a(double back); void probe_b(double value,bool alive);
#define SoftwareSerial_h
namespace A {
#include SKETCH_A
}
namespace B {
#include SKETCH_B
}
static FILE *out;
void probe_a(double back){ if(t_ms%50==0) fprintf(out,"A %u %g\n",t_ms,back); }
void probe_b(double value,bool alive){ if(t_ms%50==0) fprintf(out,"B %u %g %d\n",t_ms,value,alive?1:0); }
int main(){ out=fopen(OUT_DIR "/link.txt","w");
 A::setup(); B::setup();
 for(t_ms=0;t_ms<2000;t_ms++){
  if(t_ms==333){ const uint8_t noise[]={0x00,0xA5,0x13,0xA5,0x5A,7,3,0,0,0xE0,0x40,0x00,0xA5,0x5A,8,3,0,0,0xE0,0x40,0x6D}; for(uint8_t c:noise) wire[A::studio_link_uart.tx].push_back(c); } // 7.0 on channel 3 with a bad CRC, then a valid frame of network 8
  A::studio_link_uart.silent=t_ms>=1200;
  if(t_ms<1200) A::loop();
  B::loop();
 }
 fclose(out); return 0; }
