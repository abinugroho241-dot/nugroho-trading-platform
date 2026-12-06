#include <math.h>
int run(int n,const double *bars,const double *atr,const double *sig,const long long *ts,int hold,double rr,double spread,double *curve,double *ledger,int *counts){
 double eq=250.,cost=.07,sl=.05;int last=0,nt=0,skip=0,busy=0;
 for(int i=1;i+hold<n;i++){
  if(sig[i-1]==0||!isfinite(atr[i-1])||ts[i]-ts[i-1]!=300000000000LL)continue;
  if(i<last){busy++;continue;}
  int d=(int)sig[i-1];double o=bars[i*4],entry=o+(d==1?spread:0)+d*sl,dist=atr[i-1];
  int oz=(int)fmin(eq*.005/(dist+cost+sl),eq*100/entry);
  if(oz<1){skip++;continue;}
  for(int k=last;k<i;k++)curve[k]=eq;
  double stop=entry-d*dist,tp=entry+d*dist*rr,shift=d==-1?spread:0;
  for(int j=i;j<i+hold;j++){
   double o=bars[j*4],h=bars[j*4+1],l=bars[j*4+2],c=bars[j*4+3];int hit=d==1?l+shift<=stop:h+shift>=stop,target=d==1?h+shift>=tp:l+shift<=tp;
   if(hit||target||j==i+hold-1){
    double price=hit?(d==1?fmin(o+shift,stop):fmax(o+shift,stop)):target?tp:c+shift;
    double pnl=(d*(price-d*sl-entry)-cost)*oz;eq+=pnl;double *t=ledger+nt*7;t[0]=i;t[1]=j;t[2]=d;t[3]=pnl;t[4]=eq;t[5]=oz;t[6]=hit?0:target?1:2;nt++;curve[j]=eq;last=j+1;break;
   }
   curve[j]=eq+(d*(c+shift-entry)-cost)*oz;
  }
 }
 for(int i=last;i<n;i++)curve[i]=eq;counts[0]=skip;counts[1]=busy;return nt;
}
