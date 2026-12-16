import unittest,importlib.util,pathlib,tempfile,json
P=pathlib.Path(__file__).resolve().parents[1]/'scripts'/'market-products.py'
spec=importlib.util.spec_from_file_location('market',P);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class MarketTests(unittest.TestCase):
 def test_country_provenance_and_nutrients(self):
  r={'code':'1234567890123','product_name':[{'lang':'fa','text':'پیتزا'},{'lang':'en','text':'Pizza'}],'countries_tags':['en:iran'],'nutriments':[{'name':'energy-kcal','100g':250},{'name':'proteins','100g':12},{'name':'sodium','100g':.5}],'serving_quantity':100,'serving_quantity_unit':'g'}
  x=m.canonical(r);self.assertEqual(x['countries'],['en:iran']);self.assertIn('Pizza',x['aliases']);self.assertEqual(x['nutrients']['sodium'],500);self.assertEqual(x['portions'][0]['amount'],100)
  self.assertIsNone(m.canonical({**r,'countries_tags':[]}));self.assertIsNone(m.canonical({**r,'nutriments':[]}));self.assertIsNone(m.canonical({**r,'nutriments':[{'name':'energy-kcal','100g':9999}]}))
 def test_national_imports(self):
  import sys
  sys.path.insert(0,str(P.parent))
  import national_foods as n
  rows=n.indonesia(b'id,calories,proteins,fat,carbohydrate,name,image\n1,130,2,1,28,Nasi putih,https://example.test/img\n2,0,20,20,20,Bad,\n3,,1,1,1,Unknown,\n')
  self.assertEqual(len(rows),1);self.assertEqual(rows[0]['market'],'indonesia');self.assertEqual(rows[0]['nutrients']['kcal'],130);self.assertNotIn('image',rows[0])
  rows=n.uk(json.dumps({'foods':[{'id':'cofid:1','source':'uk_cofid','name':'Bread','energyKcal':250,'proteinG':9,'fibreG':5},{'id':'us:1','source':'usda_fndds','name':'Bread','energyKcal':250}]}).encode())
  self.assertEqual(len(rows),1);self.assertEqual(rows[0]['market'],'united-kingdom')
if __name__=='__main__':unittest.main()
