import type {InterfaceLanguage} from "../chart/time";
export const tabLabels={
 "Market & Chart":{id:"Grafik",en:"Chart"},
 "Indicators":{id:"Indikator",en:"Indicators"},
 "Pine Editor":{id:"Pine Editor",en:"Pine Editor"},
 "Custom Lab":{id:"Lab Kustom",en:"Custom Lab"},
 "Backtesting":{id:"Backtesting",en:"Backtesting"},
 "Optimization":{id:"Optimasi",en:"Optimization"},
 "Alerts":{id:"Peringatan",en:"Alerts"},
 "Research Reports":{id:"Laporan",en:"Reports"},
 "Version History":{id:"Riwayat Versi",en:"Versions"},
 "System Settings":{id:"Pengaturan",en:"Settings"}
} as const;
export const mainTabs=["Market & Chart","Indicators","Pine Editor","Backtesting","Optimization"] as const;
export const secondaryTabs=["Custom Lab","Alerts","Research Reports","Version History","System Settings"] as const;
export function labelForTab(tab:keyof typeof tabLabels,language:InterfaceLanguage){
 return tabLabels[tab][language];
}
