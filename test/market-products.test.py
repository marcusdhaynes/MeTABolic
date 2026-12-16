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
 def test_official_workbook_parsers(self):
  import sys,io,zipfile
  sys.path.insert(0,str(P.parent))
  from xlsx_rows import sheets
  from official_foods import ciqual
  from xml.sax.saxutils import escape
  def book(rows,name):
   data=io.BytesIO()
   ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
   with zipfile.ZipFile(data,'w') as z:
    z.writestr('xl/workbook.xml','<workbook xmlns="'+ns+'" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="'+name+'" r:id="r1"/></sheets></workbook>')
    z.writestr('xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>')
    xml='<worksheet xmlns="'+ns+'"><sheetData>'
    for i,row in enumerate(rows,1):
     xml+='<row r="'+str(i)+'">'+''.join('<c r="'+chr(65+j)+str(i)+'" t="inlineStr"><is><t>'+escape(str(v))+'</t></is></c>' for j,v in enumerate(row))+'</row>'
    z.writestr('xl/worksheets/sheet1.xml',xml+'</sheetData></worksheet>')
   return data.getvalue()
  b=book([['','','','','','','alim_code','name','','Energy, Regulation EU No 1169 2011 (kcal 100g)','Protein (g 100g)'],['','','','','','','1','Bread','','200','8']],'food composition')
  self.assertEqual(list(sheets(b))[0][1][1][7],'Bread')
  rows=ciqual(b,{'1':'Pain'});self.assertEqual(rows[0]['market'],'france');self.assertEqual(rows[0]['aliases'],['Pain']);self.assertEqual(rows[0]['nutrients']['kcal'],200)
if __name__=='__main__':unittest.main()
