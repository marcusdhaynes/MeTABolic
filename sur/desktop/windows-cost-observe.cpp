// Read-only diagnostic: no changes to network settings, route, or app.
#include <windows.h>
#include <netlistmgr.h>
#include <wrl/client.h>
#include <winrt/Windows.Networking.Connectivity.h>
#include <iostream>
#include <cstring>
using Microsoft::WRL::ComPtr;
using namespace winrt::Windows::Networking::Connectivity;
int main(){
  try{
    winrt::init_apartment(winrt::apartment_type::multi_threaded);
    auto profile=NetworkInformation::GetInternetConnectionProfile();
    if(!profile){std::cout<<"No preferred WinRT profile\n";return 0;}
    auto wc=profile.GetConnectionCost();
    std::cout<<"WinRT actual cost="<<int(wc.NetworkCostType())<<" restricted="<<wc.BackgroundDataUsageRestricted()<<"\n";
    auto adapter=profile.NetworkAdapter();
    if(!adapter){std::cout<<"No preferred WinRT adapter; no route association\n";return 0;}
    auto id=adapter.NetworkAdapterId();
    ComPtr<INetworkListManager> nlm;
    auto hr=CoCreateInstance(CLSID_NetworkListManager,nullptr,CLSCTX_ALL,IID_PPV_ARGS(&nlm));
    if(FAILED(hr)){std::cout<<"NLM unavailable, HRESULT="<<std::hex<<hr<<"\n";return 0;}
    ComPtr<IEnumNetworkConnections> connections;
    hr=nlm->GetNetworkConnections(&connections);
    if(FAILED(hr)){std::cout<<"NLM enumeration unavailable, HRESULT="<<std::hex<<hr<<"\n";return 0;}
    unsigned matched=0,observed=0;
    for(unsigned n=0;n<128;n++){
      ComPtr<INetworkConnection> c;ULONG count=0;
      if(connections->Next(1,&c,&count)!=S_OK||count!=1)break;
      GUID guid{};if(FAILED(c->GetAdapterId(&guid))||std::memcmp(&guid,&id,sizeof(GUID))!=0)continue;
      matched++;
      VARIANT_BOOL internet=VARIANT_FALSE;
      if(FAILED(c->get_IsConnectedToInternet(&internet))||internet!=VARIANT_TRUE){std::cout<<"Matched adapter has no NLM Internet connectivity\n";continue;}
      ComPtr<INetworkConnectionCost> nc;if(FAILED(c.As(&nc))){std::cout<<"Matched adapter lacks NLM cost interface\n";continue;}
      DWORD cost=0;hr=nc->GetCost(&cost);
      if(SUCCEEDED(hr)){observed++;std::cout<<"Matched preferred adapter actual NLM cost bits=0x"<<std::hex<<cost<<std::dec<<"\n";}
      else std::cout<<"Matched adapter actual NLM cost failed HRESULT=0x"<<std::hex<<hr<<std::dec<<"\n";
    }
    std::cout<<"Preferred adapter matches="<<matched<<"; cost results="<<observed<<"\n";
  }catch(const winrt::hresult_error& e){std::cout<<"WinRT unavailable HRESULT=0x"<<std::hex<<static_cast<unsigned>(e.code().value)<<"\n";}
  return 0;
}
