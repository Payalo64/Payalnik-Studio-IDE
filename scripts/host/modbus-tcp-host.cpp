// Host harness for Modbus TCP: a fake Wi-Fi stack (servers, clients, in-memory connections) under a
// generated TCP master (A), slave (B, port 502) and read-only slave (C, port 503). After 3 s of A
// polling B, the harness connects as an outside client and sends raw MBAP requests.
// Driven by scripts/modbus-host-check.cjs.
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <math.h>
#include <deque>
#include <map>
#include <memory>
#include <vector>
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
#define WL_CONNECTED 3
static uint32_t t_ms=0;
uint32_t millis(){return t_ms;}
uint32_t micros(){return t_ms*1000u;}
int digitalRead(int p){return p==2?((t_ms/200)%2):0;}
void digitalWrite(int,int){}
void pinMode(int,int){}
int analogRead(int){return 0;}
void analogWrite(int,int){}
template<class T,class L,class H> T constrain(T x,L l,H h){return x<l?l:(x>h?h:x);}
struct FakeSerial{ void begin(long){} int available(){return 0;} int read(){return -1;} size_t write(uint8_t){return 1;} int availableForWrite(){return 64;} } Serial;
struct IPAddress{ uint8_t b[4]; IPAddress(int a,int c,int d,int e){b[0]=a;b[1]=c;b[2]=d;b[3]=e;} };
struct Conn{ std::deque<uint8_t> up, down; bool open=true; };   // up: client → server
static std::map<uint16_t,std::deque<std::shared_ptr<Conn>>> pending;
static std::map<uint16_t,bool> listening;
static int connects=0;
struct WiFiClient{
 std::shared_ptr<Conn> c; bool server=false;
 explicit operator bool() const { return (bool)c; }
 bool connected(){ return c && c->open; }
 std::deque<uint8_t> &in(){ return server?c->up:c->down; }
 std::deque<uint8_t> &out(){ return server?c->down:c->up; }
 int available(){ return connected()?(int)in().size():0; }
 int read(){ if(!c||in().empty())return -1; int v=in().front(); in().pop_front(); return v; }
 size_t write(const uint8_t *b,size_t n){ if(!connected())return 0; for(size_t i=0;i<n;i++)out().push_back(b[i]); return n; }
 void stop(){ if(c)c->open=false; c.reset(); }
 void setNoDelay(bool){} void setTimeout(int){}
 int connect(IPAddress ip,uint16_t port,int32_t=0){ connects++; stop(); if(ip.b[0]!=192||ip.b[1]!=168||ip.b[2]!=4||ip.b[3]!=1||!listening[port])return 0; c=std::make_shared<Conn>(); server=false; pending[port].push_back(c); return 1; }
};
struct WiFiServer{ uint16_t port; WiFiServer(uint16_t p,int=0):port(p){} void begin(){listening[port]=true;}
 WiFiClient accept(){ WiFiClient w; auto &q=pending[port]; if(!q.empty()){ w.c=q.front(); q.pop_front(); w.server=true; } return w; }
 WiFiClient available(){ return accept(); } };
void probe_a(double t,double st,bool ok_t,bool ok_bad,bool ok_absent); void probe_b(double sp,double led,bool ok);
namespace A {
#include SKETCH_A
}
namespace B {
#include SKETCH_B
}
namespace C {
#include SKETCH_C
}
static FILE *out;
void probe_a(double t,double st,bool ok_t,bool ok_bad,bool ok_absent){ if(t_ms%50==0) fprintf(out,"A %u %g %g %d %d %d\n",t_ms,t,st,ok_t,ok_bad,ok_absent); }
void probe_b(double sp,double led,bool ok){ if(t_ms%50==0) fprintf(out,"B %u %g %g %d\n",t_ms,sp,led,ok); }
// Outside client: sends raw bytes, runs the slaves for 20 ms and logs what came back.
static void ask(WiFiClient &cl,const char *name,std::vector<uint8_t> q){
 cl.write(q.data(),q.size());
 for(int i=0;i<20;i++){ t_ms++; B::loop(); C::loop(); }
 fprintf(out,"R %s",name); while(cl.available()) fprintf(out," %02X",cl.read()); fprintf(out,"%s\n",cl.connected()?"":" CLOSED");
}
int main(){ out=fopen(OUT_DIR "/modbus-tcp.txt","w");
 B::setup(); C::setup(); A::setup();
 for(t_ms=0;t_ms<3000;t_ms++){ A::loop(); B::loop(); C::loop(); }
 A::studio_mbt.stop();
 for(int i=0;i<600;i++){ t_ms++; B::loop(); C::loop(); }
 fprintf(out,"CONNECTS %d\n",connects);
 IPAddress ip(192,168,4,1);
 WiFiClient cl; cl.connect(ip,502);
 ask(cl,"read-input",{0,1,0,0,0,6,5,4,0,0,0,1});
 ask(cl,"unit-255",{0,2,0,0,0,6,255,3,0,10,0,2});
 ask(cl,"other-unit",{0,3,0,0,0,6,7,3,0,10,0,2});
 ask(cl,"pipelined",{0,4,0,0,0,6,5,1,0,3,0,1, 0,5,0,0,0,6,5,2,0,7,0,1});
 ask(cl,"split-1",{0,6,0,0,0,6,5});
 ask(cl,"split-2",{4,0,0,0,1});
 ask(cl,"illegal-address",{0,7,0,0,0,6,5,3,0,99,0,1});
 ask(cl,"bad-protocol",{0,8,0,1,0,6,5,4,0,0,0,1});
 WiFiClient ro; ro.connect(ip,503);
 ask(ro,"read-only-write",{0,9,0,0,0,6,5,6,0,10,0x41,0x20});
 ask(ro,"read-only-read",{0,10,0,0,0,6,5,3,0,10,0,2});
 fclose(out); return 0; }
