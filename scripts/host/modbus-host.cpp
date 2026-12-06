// Host harness for Modbus RTU: compiles a generated master (A) and slave (B) against a fake Arduino
// core in separate namespaces, joins A's TX to B's RX and back, runs both for 3 s of simulated time,
// then lets the harness play an outside master and sends B raw requests (unknown function, unknown
// address, another slave id, broadcast write, broken CRC). Driven by scripts/modbus-host-check.cjs.
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <math.h>
#include <deque>
#include <map>
#include <vector>
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
#define SERIAL_8N1 0
static uint32_t t_ms=0;
uint32_t millis(){return t_ms;}
uint32_t micros(){return t_ms*1000u;}
int digitalRead(int p){return p==2?((t_ms/200)%2):0;}
static std::map<int,int> de_level;
void digitalWrite(int p,int v){de_level[p]=v;}
void pinMode(int,int){}
int analogRead(int){return 0;}
void analogWrite(int,int){}
template<class T,class L,class H> T constrain(T x,L l,H h){return x<l?l:(x>h?h:x);}
static std::map<int,std::deque<uint8_t>> wire;  // keyed by the TX pin that drives it
static int de_bad=0;                            // bytes sent while a DE pin was LOW
struct SoftwareSerial{ int rx,tx; bool silent=false; SoftwareSerial(int r,int t):rx(r),tx(t){}
 void begin(long){} int available(){return (int)wire[rx].size();} int read(){if(wire[rx].empty())return -1;int b=wire[rx].front();wire[rx].pop_front();return b;}
 void flush(){}
 size_t write(const uint8_t*b,size_t n){ if(de_level.count(DE_PIN)&&de_level[DE_PIN]!=HIGH&&tx==DE_TX)de_bad+=n; if(!silent)for(size_t i=0;i<n;i++)wire[tx].push_back(b[i]);return n;} };
struct FakeSerial{ void begin(long){} int available(){return 0;} int read(){return -1;} size_t write(uint8_t){return 1;} int availableForWrite(){return 64;} } Serial;
void probe_a(double t,double st,bool ok_t,bool ok_bad,bool ok_absent); void probe_b(double sp,double led,bool ok);
#define SoftwareSerial_h
namespace A {
#include SKETCH_A
}
namespace B {
#include SKETCH_B
}
static FILE *out;
void probe_a(double t,double st,bool ok_t,bool ok_bad,bool ok_absent){ if(t_ms%50==0) fprintf(out,"A %u %g %g %d %d %d\n",t_ms,t,st,ok_t,ok_bad,ok_absent); }
void probe_b(double sp,double led,bool ok){ if(t_ms%50==0) fprintf(out,"B %u %g %g %d\n",t_ms,sp,led,ok); }
static uint16_t crc(const std::vector<uint8_t>&d){uint16_t c=0xFFFF;for(uint8_t b:d){c^=b;for(int i=0;i<8;i++)c=(c&1)?(c>>1)^0xA001:c>>1;}return c;}
// Sends a raw request to B (CRC appended unless broken), runs B for 20 ms and logs B's reply bytes.
static void ask(const char *name,std::vector<uint8_t> q,bool broken=false){
 const uint16_t c=crc(q); q.push_back(c&0xFF); q.push_back(c>>8); if(broken) q.back()^=0x55;
 for(uint8_t b:q) wire[B::studio_mb_uart.rx].push_back(b);
 std::deque<uint8_t> &r=wire[B::studio_mb_uart.tx]; r.clear();
 for(int i=0;i<20;i++){t_ms++;B::loop();}
 fprintf(out,"R %s",name); for(uint8_t b:r) fprintf(out," %02X",b); fprintf(out,"\n"); r.clear();
}
int main(){ out=fopen(OUT_DIR "/modbus.txt","w");
 A::setup(); B::setup();
 for(t_ms=0;t_ms<3600;t_ms++){
  if(t_ms<3000) A::loop();
  B::loop();
 }
 // The harness is now the master on B's bus.
 ask("illegal-function",{5,0x2B,0,0,0,1});
 ask("illegal-address",{5,3,0,99,0,1});
 ask("other-slave",{7,3,0,0,0,1});
 ask("broken-crc",{5,4,0,0,0,1},true);
 ask("read-input",{5,4,0,0,0,1});
 ask("read-holding-f32",{5,3,0,10,0,2});
 ask("broadcast-write",{0,6,0,10,0x41,0x20});   // high word of 10.0f
 ask("read-after-broadcast",{5,3,0,10,0,2});
 ask("write-coils",{5,15,0,3,0,1,1,1});
 ask("read-coil",{5,1,0,3,0,1});
 ask("read-discrete",{5,2,0,7,0,1});
 ask("bad-count",{5,3,0,0,0,200});
 fprintf(out,"DE %d\n",de_bad);
 fclose(out); return 0; }
