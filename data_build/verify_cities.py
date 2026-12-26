# Cross-check reference coordinates against GeoNames (geonamescache, cities15000 dataset).
import json, math, geonamescache
gc = geonamescache.GeonamesCache(min_city_population=500)
cities = gc.get_cities()
# id, ko, en, ISO2, my_lat, my_lon, geonames search names, region, note
REF = [
 ("kyiv","키이우","Kyiv","UA",50.45,30.52,["Kyiv","Kiev"],"EE",""),
 ("kharkiv","하르키우","Kharkiv","UA",49.99,36.23,["Kharkiv"],"EE",""),
 ("odesa","오데사","Odesa","UA",46.48,30.72,["Odesa","Odessa"],"EE",""),
 ("lviv","리비우","Lviv","UA",49.84,24.03,["Lviv"],"EE",""),
 ("dnipro","도니프로","Dnipro","UA",48.46,35.04,["Dnipro"],"EE",""),
 ("zaporizhzhia","자포리자","Zaporizhzhia","UA",47.84,35.14,["Zaporizhzhia"],"EE",""),
 ("kherson","헤르손","Kherson","UA",46.64,32.61,["Kherson"],"EE",""),
 ("donetsk","도네츠크","Donetsk","UA",48.02,37.80,["Donetsk"],"EE",""),
 ("luhansk","루한스크","Luhansk","UA",48.57,39.31,["Luhansk"],"EE",""),
 ("moscow","모스크바","Moscow","RU",55.76,37.62,["Moscow"],"EE",""),
 ("stpetersburg","상트페테르부르크","Saint Petersburg","RU",59.94,30.31,["Saint Petersburg"],"EE",""),
 ("belgorod","벨고로드","Belgorod","RU",50.60,36.59,["Belgorod"],"EE",""),
 ("rostov","로스토프나도누","Rostov-on-Don","RU",47.23,39.72,["Rostov-na-Donu","Rostov-on-Don"],"EE",""),
 ("minsk","민스크","Minsk","BY",53.90,27.56,["Minsk"],"EE",""),
 ("warsaw","바르샤바","Warsaw","PL",52.23,21.01,["Warsaw"],"EE",""),
 ("bucharest","부쿠레슈티","Bucharest","RO",44.43,26.10,["Bucharest"],"EE",""),
 ("jerusalem","예루살렘","Jerusalem","IL",31.77,35.22,["Jerusalem"],"ME","status-disputed"),
 ("telaviv","텔아비브","Tel Aviv","IL",32.08,34.78,["Tel Aviv"],"ME",""),
 ("gaza","가자시티","Gaza City","PS",31.50,34.47,["Gaza"],"ME",""),
 ("ramallah","라말라","Ramallah","PS",31.90,35.20,["Ramallah"],"ME",""),
 ("beirut","베이루트","Beirut","LB",33.89,35.50,["Beirut"],"ME",""),
 ("damascus","다마스쿠스","Damascus","SY",33.51,36.29,["Damascus"],"ME",""),
 ("tehran","테헤란","Tehran","IR",35.69,51.39,["Tehran"],"ME",""),
 ("baghdad","바그다드","Baghdad","IQ",33.31,44.37,["Baghdad"],"ME",""),
 ("sanaa","사나","Sanaa","YE",15.35,44.21,["Sanaa","Sana'a"],"ME",""),
 ("aden","아덴","Aden","YE",12.79,45.03,["Aden"],"ME",""),
 ("riyadh","리야드","Riyadh","SA",24.71,46.68,["Riyadh"],"ME",""),
 ("doha","도하","Doha","QA",25.29,51.53,["Doha"],"ME",""),
 ("abudhabi","아부다비","Abu Dhabi","AE",24.45,54.38,["Abu Dhabi"],"ME",""),
 ("muscat","무스카트","Muscat","OM",23.59,58.41,["Muscat"],"ME",""),
 ("amman","암만","Amman","JO",31.95,35.93,["Amman"],"ME",""),
 ("seoul","서울","Seoul","KR",37.57,126.98,["Seoul"],"EA",""),
 ("pyongyang","평양","Pyongyang","KP",39.03,125.75,["Pyongyang"],"EA",""),
 ("busan","부산","Busan","KR",35.18,129.08,["Busan"],"EA",""),
 ("tokyo","도쿄","Tokyo","JP",35.68,139.69,["Tokyo"],"EA",""),
 ("okinawa","오키나와(나하)","Okinawa (Naha)","JP",26.21,127.68,["Naha"],"EA",""),
 ("beijing","베이징","Beijing","CN",39.90,116.41,["Beijing"],"EA",""),
 ("shanghai","상하이","Shanghai","CN",31.23,121.47,["Shanghai"],"EA",""),
 ("taipei","타이베이","Taipei","TW",25.03,121.57,["Taipei"],"EA",""),
 ("kaohsiung","가오슝","Kaohsiung","TW",22.63,120.30,["Kaohsiung"],"EA",""),
 ("manila","마닐라","Manila","PH",14.60,120.98,["Manila"],"EA",""),
 ("hanoi","하노이","Hanoi","VN",21.03,105.85,["Hanoi"],"EA",""),
 ("singapore","싱가포르","Singapore","SG",1.29,103.85,["Singapore"],"EA",""),
 ("newdelhi","뉴델리","New Delhi","IN",28.61,77.21,["New Delhi"],"EA",""),
 ("islamabad","이슬라마바드","Islamabad","PK",33.68,73.05,["Islamabad"],"EA",""),
 ("canberra","캔버라","Canberra","AU",-35.28,149.13,["Canberra"],"EA",""),
 ("washington","워싱턴 D.C.","Washington, D.C.","US",38.91,-77.04,["Washington","Washington, D.C."],"OT",""),
 ("newyork","뉴욕","New York","US",40.71,-74.01,["New York City","New York"],"OT",""),
 ("london","런던","London","GB",51.51,-0.13,["London"],"OT",""),
 ("paris","파리","Paris","FR",48.86,2.35,["Paris"],"OT",""),
 ("berlin","베를린","Berlin","DE",52.52,13.40,["Berlin"],"OT",""),
 ("brussels","브뤼셀","Brussels","BE",50.85,4.35,["Brussels"],"OT",""),
 ("ankara","앙카라","Ankara","TR",39.93,32.86,["Ankara"],"OT",""),
 ("istanbul","이스탄불","Istanbul","TR",41.01,28.98,["Istanbul"],"OT",""),
 ("cairo","카이로","Cairo","EG",30.04,31.24,["Cairo"],"OT",""),
 ("khartoum","하르툼","Khartoum","SD",15.50,32.56,["Khartoum"],"OT",""),
 ("omdurman","옴두르만(하르툼 인근)","Omdurman (Khartoum area)","SD",15.64,32.48,["Omdurman"],"OT","interpreted:키르툼 인근 지역"),
 ("addisababa","아디스아바바","Addis Ababa","ET",9.03,38.74,["Addis Ababa"],"OT",""),
 ("mogadishu","모가디슈","Mogadishu","SO",2.04,45.34,["Mogadishu"],"OT",""),
 ("quito","키토","Quito","EC",-0.18,-78.47,["Quito"],"OT",""),
 ("caracas","카라카스","Caracas","VE",10.49,-66.88,["Caracas"],"OT",""),
 # infrastructure nodes (added; not in spec list)
 ("djibouti","지부티","Djibouti","DJ",11.59,43.15,["Djibouti"],"INF","added-node"),
 ("marseille","마르세유","Marseille","FR",43.30,5.37,["Marseille"],"INF","added-node"),
]
def hav(a,b,c,d):
    R=6371.0; p1,p2=math.radians(a),math.radians(c); dp=p2-p1; dl=math.radians(d-b)
    h=math.sin(dp/2)**2+math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 2*R*math.asin(math.sqrt(h))
out=[]; problems=[]
for (cid,ko,en,cc,la,lo,names,reg,note) in REF:
    cands=[]
    for gid,c in cities.items():
        if c['countrycode']!=cc: continue
        nm=[c['name']]+[a for a in c.get('alternatenames',[]) if a]
        if any(n in nm for n in names):
            cands.append(c)
    if not cands:
        problems.append((cid,'NOT FOUND')); out.append(dict(id=cid,ko=ko,en=en,cc=cc,lat=la,lon=lo,pop=None,gid=None,src='manual',region=reg,note=note,dkm=None)); continue
    # choose the candidate nearest to the reference
    best=min(cands,key=lambda c:hav(la,lo,c['latitude'],c['longitude']))
    d=hav(la,lo,best['latitude'],best['longitude'])
    if d>25: problems.append((cid,f'{d:.1f}km',best['name']))
    out.append(dict(id=cid,ko=ko,en=en,cc=cc,lat=round(best['latitude'],4),lon=round(best['longitude'],4),pop=best['population'],gid=best['geonameid'],gname=best['name'],src='GeoNames',region=reg,note=note,dkm=round(d,2)))
json.dump(out,open('cities_verified.json','w'),ensure_ascii=False,indent=1)
for o in out: print(f"{o['id']:14s} {o['cc']} ref->geo {o['dkm']}km pop={o['pop']} gid={o['gid']} {o.get('gname','')}")
print('PROBLEMS:',problems)
