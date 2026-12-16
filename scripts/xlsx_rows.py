"""Read source XLSX tables with the Python standard library; never execute formulas."""
import io,zipfile,posixpath,re,xml.etree.ElementTree as ET
NS='{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
REL='{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
def col_index(ref):
 n=0
 for c in re.match(r'[A-Z]+',ref).group():n=n*26+ord(c)-64
 return n-1
def sheets(blob):
 with zipfile.ZipFile(io.BytesIO(blob)) as z:
  ss=[]
  if 'xl/sharedStrings.xml' in z.namelist():
   root=ET.fromstring(z.read('xl/sharedStrings.xml'))
   ss=[''.join(t.text or '' for t in si.iter(NS+'t')) for si in root.findall(NS+'si')]
  wb=ET.fromstring(z.read('xl/workbook.xml'))
  rels={x.attrib['Id']:x.attrib['Target'] for x in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
  for sheet in wb.find(NS+'sheets'):
   target=rels[sheet.attrib[REL+'id']]
   path=target.lstrip('/') if target.startswith('/') else posixpath.normpath(posixpath.join('xl',target))
   rows=[]
   with z.open(path) as f:
    for _,node in ET.iterparse(f,events=('end',)):
     if node.tag!=NS+'row':continue
     number=int(node.get('r',len(rows)+1))
     while len(rows)<number-1:rows.append([])
     row=[]
     for cell in node.findall(NS+'c'):
      i=col_index(cell.get('r'));v=cell.findtext(NS+'v');kind=cell.get('t')
      if kind=='s' and v is not None:v=ss[int(v)]
      elif kind=='inlineStr':v=''.join(t.text or '' for t in cell.iter(NS+'t'))
      elif kind=='e':v=None
      while len(row)<=i:row.append(None)
      row[i]=v
     rows.append(row);node.clear()
   yield sheet.attrib['name'],rows
def cell(row,index):
 return row[index] if 0<=index<len(row) else None
