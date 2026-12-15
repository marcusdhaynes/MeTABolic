import unittest,tempfile,json,sqlite3,pathlib,importlib.util,gzip,zipfile
P=pathlib.Path(__file__).resolve().parents[1]/'scripts'/'bulk-food-index.py'
spec=importlib.util.spec_from_file_location('bulk',P);bulk=importlib.util.module_from_spec(spec);spec.loader.exec_module(bulk)
class TestBulkIndex(unittest.TestCase):
 def test_import_and_fts(self):
  with tempfile.TemporaryDirectory() as td:
   d=pathlib.Path(td);catalog=d/'catalog.json';off=d/'off.tsv.gz';fdc=d/'fdc.zip';out=d/'food.sqlite'
   catalog.write_text(json.dumps({'items':[{'id':'rice','name':'Rice','aliases':['برنج','nasi putih'],'source':'USDA fixture','reference':'https://example.test/rice','nutrients':{'kcal':130}}]}))
   with gzip.open(off,'wt',encoding='utf-8') as f:f.write('code\tproduct_name\tenergy-kcal_100g\tbrands\tcountries_tags\n0012345678901\tMilk\t60\tBrand\ten:indonesia\n1234567890123\tUnknown\t\tBrand\t\n')
   with zipfile.ZipFile(fdc,'w') as z:
    z.writestr('food.csv','fdc_id,data_type,description\n1,branded_food,Milk\n2,foundation_food,Other\n')
    z.writestr('branded_food.csv','fdc_id,gtin_upc,brand_owner,serving_size,serving_size_unit\n1,0012345678901,Brand,100,g\n')
    z.writestr('food_nutrient.csv','fdc_id,nutrient_id,amount\n1,1008,60\n1,1003,3\n2,1008,100\n')
   stats=bulk.build(out,catalog,off,fdc);self.assertEqual(stats['source_rows'],3);self.assertEqual(stats['distinct_identities'],2)
   with sqlite3.connect(out) as db:
    self.assertEqual(db.execute('SELECT COUNT(*) FROM food_fts WHERE food_fts MATCH ?',('"برنج"*',)).fetchone()[0],1)
    self.assertEqual(db.execute('SELECT COUNT(*) FROM foods WHERE barcode=?',('12345678901',)).fetchone()[0],2)
    self.assertEqual(db.execute('SELECT COUNT(*) FROM foods WHERE source=?',('USDA Branded',)).fetchone()[0],1)
if __name__=='__main__':unittest.main()
