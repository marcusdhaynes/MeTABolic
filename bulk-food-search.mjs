import {DatabaseSync} from 'node:sqlite';
import {foodSearchText,foodInMarket,canonicalFoodQuery} from './public/catalog.mjs';
let index;
export function searchBulkFoods(query,market='',limit=50){
 const path=process.env.METABOLIC_FOOD_INDEX;if(!path)return [];
 if(!index)index=new DatabaseSync(path,{readOnly:true});
 const normalized=canonicalFoodQuery(query)||foodSearchText(query),n=Math.max(1,Math.min(100,Number(limit)||50));
 if(!normalized)return [];
 let rows;
 if(/^\d{8,14}$/.test(normalized))rows=index.prepare("SELECT payload FROM foods WHERE barcode=? AND (?='' OR instr(markets,'|'||?||'|')>0) LIMIT ?").all(normalized.replace(/^0+(?=\d)/,''),market,market,n);
 else{const terms=normalized.split(' ').filter(Boolean).slice(0,12).map(x=>'"'+x+'"*').join(' AND ');
 rows=index.prepare("SELECT f.payload FROM food_fts JOIN foods f ON f.rowid=food_fts.rowid WHERE food_fts MATCH ? AND (?='' OR instr(f.markets,'|'||?||'|')>0) ORDER BY bm25(food_fts) LIMIT ?").all(terms,market,market,n)}
 return rows.map(r=>JSON.parse(r.payload)).filter(x=>foodInMarket(x,market))
}
