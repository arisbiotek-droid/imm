export const APPS_SCRIPT_CODE = `function doGet(e) {
  if (e && e.parameter && e.parameter.action === 'getImage') {
    var resImg = getImageData(e.parameter.id || e.parameter.path || '', e.parameter.path || '');
    return ContentService.createTextOutput(JSON.stringify(resImg))
      .setMimeType(ContentService.MimeType.JSON);
  }
  return ContentService.createTextOutput(JSON.stringify(getAllData()))
    .setMimeType(ContentService.MimeType.JSON);
}

function findFolderByRelativeName_(ss, folderName) {
  if (!folderName) return null;
  try {
    var ssFile = DriveApp.getFileById(ss.getId());
    var parents = ssFile.getParents();
    while (parents.hasNext()) {
      var parent = parents.next();
      var sub = parent.getFoldersByName(folderName);
      if (sub.hasNext()) return sub.next();
    }
    var globalFolders = DriveApp.getFoldersByName(folderName);
    if (globalFolders.hasNext()) return globalFolders.next();
  } catch (err) {}
  return null;
}

function getImageData(idOrPath, fallbackPath) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var file = null;
  try {
    var candidateId = String(idOrPath || '').trim();
    if (candidateId && candidateId.indexOf('/') === -1 && candidateId.indexOf('.') === -1 && candidateId.length >= 15) {
      file = DriveApp.getFileById(candidateId);
    }
  } catch (err) {
    file = null;
  }

  if (!file) {
    var relPath = String(fallbackPath || idOrPath || '').trim();
    var slashIdx = relPath.indexOf('/');
    if (slashIdx > 0) {
      var folderName = relPath.substring(0, slashIdx).trim();
      var fileName = relPath.substring(slashIdx + 1).trim();
      var folder = findFolderByRelativeName_(ss, folderName);
      if (folder && fileName) {
        var files = folder.getFilesByName(fileName);
        if (files.hasNext()) file = files.next();
      }
    }
  }

  if (!file) {
    return { status: 'error', message: 'File gambar tidak ditemukan di Google Drive.' };
  }

  try {
    var blob = file.getBlob();
    var mime = blob.getContentType() || 'image/jpeg';
    var b64 = Utilities.base64Encode(blob.getBytes());
    return {
      status: 'success',
      dataUrl: 'data:' + mime + ';base64,' + b64
    };
  } catch (err) {
    return { status: 'error', message: String(err) };
  }
}

function getAllData() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  function readSheetWithHeaders(name) {
    var sh = ss.getSheetByName(name);
    if (!sh) return { headers: [], rows: [], richRows: [] };
    var range = sh.getDataRange();
    var vals = range.getDisplayValues();
    if (!vals.length) return { headers: [], rows: [], richRows: [] };
    var richVals = [];
    try {
      richVals = range.getRichTextValues();
    } catch (err) {
      richVals = [];
    }
    return {
      headers: vals[0],
      rows: vals.slice(1),
      richRows: richVals.length > 1 ? richVals.slice(1) : []
    };
  }

  function findColIndex(headers, keywords, fallbackIdx) {
    for (var i = 0; i < headers.length; i++) {
      var h = String(headers[i] || '').toLowerCase();
      for (var k = 0; k < keywords.length; k++) {
        if (h.indexOf(keywords[k]) !== -1) return i;
      }
    }
    return fallbackIdx;
  }

  function isImageText(txt) {
    if (!txt) return false;
    if (txt.indexOf('http://') === 0 || txt.indexOf('https://') === 0 || txt.indexOf('data:image/') === 0) return true;
    if (txt.indexOf('_Images/') !== -1) return true;
    return /\\.(jpe?g|png|gif|webp|bmp|heic)(\\?.*)?$/i.test(txt);
  }

  function extractCellImageValue(row, richRow, idx) {
    if (idx < 0) return '';
    var txt = String(row[idx] || '').trim();
    if (isImageText(txt)) return txt;
    if (richRow && richRow[idx]) {
      try {
        var linkUrl = richRow[idx].getLinkUrl();
        if (linkUrl) return linkUrl;
      } catch (err) {}
    }
    return '';
  }

  function extractAnyImageUrl(row, richRow, explicitIdx, preferredFallbackIdx) {
    if (typeof preferredFallbackIdx === 'number' && preferredFallbackIdx >= 0) {
      var pref = extractCellImageValue(row, richRow, preferredFallbackIdx);
      if (pref) return pref;
    }
    var byHeader = extractCellImageValue(row, richRow, explicitIdx);
    if (byHeader) return byHeader;
    for (var i = 0; i < row.length; i++) {
      var anyVal = extractCellImageValue(row, richRow, i);
      if (anyVal) return anyVal;
    }
    return '';
  }

  // Indeks cepat untuk folder gambar AppSheet (mis. BARANG KELUAR_Images/nama_file.jpg)
  var folderFileIndex = {};
  function preloadFolderIndex(rawList) {
    var folderNames = {};
    for (var i = 0; i < rawList.length; i++) {
      var val = String(rawList[i] || '').trim();
      if (!val || val.indexOf('http') === 0 || val.indexOf('data:image/') === 0) continue;
      var slash = val.indexOf('/');
      if (slash > 0) {
        folderNames[val.substring(0, slash).trim()] = true;
      }
    }
    for (var folderName in folderNames) {
      if (folderFileIndex[folderName]) continue;
      folderFileIndex[folderName] = {};
      var folder = findFolderByRelativeName_(ss, folderName);
      if (folder) {
        try {
          var files = folder.getFiles();
          while (files.hasNext()) {
            var f = files.next();
            folderFileIndex[folderName][f.getName()] = f.getId();
          }
        } catch (err) {}
      }
    }
  }

  function resolveAppSheetImage(rawVal) {
    if (!rawVal) return '';
    var parts = String(rawVal).split(/\\r?\\n|,/);
    var resolved = [];
    for (var i = 0; i < parts.length; i++) {
      var val = parts[i].trim();
      if (!val) continue;
      if (val.indexOf('http') === 0 || val.indexOf('data:image/') === 0) {
        resolved.push(val);
        continue;
      }
      var slash = val.indexOf('/');
      if (slash > 0) {
        var folderName = val.substring(0, slash).trim();
        var fileName = val.substring(slash + 1).trim();
        var fileId = folderFileIndex[folderName] && folderFileIndex[folderName][fileName];
        if (fileId) {
          resolved.push('https://drive.google.com/file/d/' + fileId + '/view');
        } else {
          resolved.push(val);
        }
      } else {
        resolved.push(val);
      }
    }
    return resolved.join('\\n');
  }

  // Sheet DAFTAR BARANG: Kolom C (r[2]) adalah NAMA BARANG
  var dbData = readSheetWithHeaders('DAFTAR BARANG');
  var dbNamaIdx = findColIndex(dbData.headers, ['nama barang', 'nama'], 2);
  var daftar_barang = dbData.rows.filter(function(r){ return r[0] || r[dbNamaIdx]; }).map(function(r){
    return {
      id: r[0] || r[dbNamaIdx],
      item_id: r[1] || '',
      nama: r[dbNamaIdx] || r[0],
      harga: r[3] || '',
      ket: r[4] || '',
      stok: Number(r[5]) || 0
    };
  });

  // Sheet BARANG MASUK
  var bmData = readSheetWithHeaders('BARANG MASUK');
  var bmImgIdx = findColIndex(bmData.headers, ['gambar', 'foto', 'image', 'link'], 16);
  var bmKondisiIdx = findColIndex(bmData.headers, ['kondisi', 'condition'], 17);
  var rawBmImgs = [];
  var barang_masuk = bmData.rows.filter(function(r){ return r[0] || r[4]; }).map(function(r, idx){
    var richRow = bmData.richRows[idx] || null;
    var rawImg = extractAnyImageUrl(r, richRow, bmImgIdx, 16);
    if (rawImg) rawBmImgs.push(rawImg);
    return {
      id: r[0],
      tanggal: r[1],
      item_id: r[2],
      barcode: r[3],
      nama: r[4],
      nama_lengkap: r[5],
      suplier: r[6],
      id_transaksi: r[7],
      jumlah: Number(r[8]) || 1,
      stok_untuk: r[9],
      penerima: r[11] || '',
      no_inv: r[15] || '',
      link_gambar: rawImg,
      kondisi: (bmKondisiIdx >= 0 && r[bmKondisiIdx]) ? r[bmKondisiIdx] : 'Baru',
      keluar_sns: []
    };
  });

  // Sheet BARANG KELUAR: Link gambar ada di Kolom I (index 8)
  var bkData = readSheetWithHeaders('BARANG KELUAR');
  var bkImgIdx = findColIndex(bkData.headers, ['gambar', 'foto', 'image', 'link'], 8);
  var bkKondisiIdx = findColIndex(bkData.headers, ['kondisi', 'condition'], 13);
  var rawBkImgs = [];
  var barang_keluar = bkData.rows.filter(function(r){ return r[0] || r[4]; }).map(function(r, idx){
    var richRow = bkData.richRows[idx] || null;
    var rawImg = extractAnyImageUrl(r, richRow, bkImgIdx, 8);
    if (rawImg) rawBkImgs.push(rawImg);
    return {
      id: r[0],
      tanggal: r[1],
      item_id: r[2],
      barcode: r[3],
      nama: r[4],
      konsumen: r[5],
      id_transaksi: r[6],
      jumlah: Number(r[7]) || 1,
      link_gambar: rawImg,
      nama_lengkap: r[9] || '',
      alamat: r[10] || '',
      no_inv: r[11] || '',
      kondisi: (bkKondisiIdx >= 0 && r[bkKondisiIdx]) ? r[bkKondisiIdx] : 'Baik'
    };
  });

  // Sheet Barang di Tarik
  var btData = readSheetWithHeaders('Barang di Tarik');
  var btKondisiIdx = findColIndex(btData.headers, ['kondisi', 'condition'], 11);
  var btMasukStokIdx = findColIndex(btData.headers, ['masuk_stok', 'stok', 'kembali'], 12);
  var btImgIdx = findColIndex(btData.headers, ['gambar', 'foto', 'image', 'link'], 13);
  var rawBtImgs = [];
  var barang_ditarik = btData.rows.filter(function(r){ return r[0] || r[4]; }).map(function(r, idx){
    var richRow = btData.richRows[idx] || null;
    var ms = btMasukStokIdx >= 0 ? String(r[btMasukStokIdx] || '').toLowerCase() : '';
    var rawImg = extractAnyImageUrl(r, richRow, btImgIdx, 13);
    if (rawImg) rawBtImgs.push(rawImg);
    return {
      id: r[0],
      tanggal: r[1],
      item_id: r[2],
      barcode: r[3],
      nama: r[4],
      konsumen: r[5],
      jumlah: Number(r[7]) || 1,
      nama_lengkap: r[9] || '',
      tgl_tarik: r[10] || '',
      kondisi: (btKondisiIdx >= 0 && r[btKondisiIdx]) ? r[btKondisiIdx] : 'Baik',
      masuk_stok: ms === 'true' || ms === 'ya' || ms === '1',
      link_gambar: rawImg
    };
  });

  // Resolve semua path AppSheet (mis. BARANG KELUAR_Images/xxx.jpg) menjadi URL Google Drive
  preloadFolderIndex(rawBmImgs.concat(rawBkImgs, rawBtImgs));
  barang_masuk.forEach(function(item) { item.link_gambar = resolveAppSheetImage(item.link_gambar); });
  barang_keluar.forEach(function(item) { item.link_gambar = resolveAppSheetImage(item.link_gambar); });
  barang_ditarik.forEach(function(item) { item.link_gambar = resolveAppSheetImage(item.link_gambar); });

  var custData = readSheetWithHeaders('CUSTOMER');
  var customers = custData.rows.filter(function(r){ return r[0]; }).map(function(r){ return r[0]; });

  var shPlan = ss.getSheetByName('plan 27');
  var planRows = shPlan ? shPlan.getDataRange().getDisplayValues() : [];
  var plan_27 = planRows.filter(function(r){ return r[0]; }).map(function(r){
    var spec = r[2] || '', param = '', aks = '';
    spec.split('|').forEach(function(p){
      var t = p.trim();
      if (t.toLowerCase().indexOf('parameter:') === 0) param = t.substring(10).trim();
      if (t.toLowerCase().indexOf('aksesoris:') === 0) aks = t.substring(10).trim();
    });
    return {
      trx_id: r[0],
      tanggal: r[1],
      spesifikasi: spec,
      sn: r[3],
      alat: r[4],
      konsumen: r[5],
      jumlah: Number(r[7]) || 1,
      no_inv: r[11] || '',
      parameter: param,
      aksesoris: aks,
      status: r[12] || 'Planned'
    };
  });

  return {
    status: 'success',
    daftar_barang: daftar_barang,
    barang_masuk: barang_masuk,
    barang_keluar: barang_keluar,
    barang_ditarik: barang_ditarik,
    customers: customers,
    plan_27: plan_27
  };
}

function doPost(e) {
  var body = JSON.parse(e.postData.contents);
  return ContentService.createTextOutput(JSON.stringify(apiAction(body.action, body.payload)))
    .setMimeType(ContentService.MimeType.JSON);
}

function apiAction(action, p) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  function resolveImageCell(rawVal, filePrefix) {
    if (!rawVal) return '';
    var lines = String(rawVal).split(/\\r?\\n+/);
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      if (line.indexOf('data:image/') === 0) {
        try {
          var parts = line.split(',');
          var mimeMatch = parts[0].match(/data:(image\\/[^;]+)/);
          var mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
          var bytes = Utilities.base64Decode(parts[1]);
          var blob = Utilities.newBlob(bytes, mime, (filePrefix || 'foto') + '_' + (i + 1) + '.jpg');
          var folders = DriveApp.getFoldersByName('MedTech Inventory Photos');
          var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder('MedTech Inventory Photos');
          var file = folder.createFile(blob);
          file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
          out.push('https://drive.google.com/file/d/' + file.getId() + '/view');
        } catch (err) {
          if (line.length < 45000) out.push(line);
        }
      } else {
        out.push(line);
      }
    }
    return out.join(', ');
  }

  function adjustStock(itemName, delta) {
    var sh = ss.getSheetByName('DAFTAR BARANG');
    if (!sh || !itemName) return;
    var vals = sh.getDataRange().getValues();
    var target = String(itemName).trim().toLowerCase();
    for (var i = 1; i < vals.length; i++) {
      var col0 = String(vals[i][0] || '').trim().toLowerCase();
      var col1 = String(vals[i][1] || '').trim().toLowerCase();
      var col2 = String(vals[i][2] || '').trim().toLowerCase();
      if (col0 === target || col1 === target || col2 === target) {
        var cur = Number(vals[i][5]) || 0;
        sh.getRange(i + 1, 6).setValue(Math.max(0, cur + delta));
        break;
      }
    }
  }

  if (action === 'add_barang_masuk') {
    var shM = ss.getSheetByName('BARANG MASUK');
    var imgM = resolveImageCell(p.link_gambar, 'BM_' + (p.id || Date.now()));
    shM.appendRow([
      p.id, p.tanggal, p.item_id, p.barcode, p.nama, p.nama_lengkap,
      p.suplier, '', p.jumlah, p.stok_untuk, '', p.penerima || '',
      '', '', '', p.no_inv || '', imgM, p.kondisi || 'Baru'
    ]);
    adjustStock(p.item_id || p.nama, Number(p.jumlah) || 1);
  } else if (action === 'edit_barang_masuk') {
    var shME = ss.getSheetByName('BARANG MASUK');
    var mVals = shME.getDataRange().getValues();
    for (var mi = 1; mi < mVals.length; mi++) {
      if (String(mVals[mi][0]).trim() === String(p.id).trim()) {
        var imgME = resolveImageCell(p.link_gambar, 'BM_' + p.id);
        shME.getRange(mi + 1, 2).setValue(p.tanggal);
        shME.getRange(mi + 1, 3).setValue(p.item_id);
        shME.getRange(mi + 1, 4).setValue(p.barcode);
        shME.getRange(mi + 1, 5).setValue(p.nama);
        shME.getRange(mi + 1, 6).setValue(p.nama_lengkap);
        shME.getRange(mi + 1, 7).setValue(p.suplier);
        shME.getRange(mi + 1, 9).setValue(Number(p.jumlah) || 1);
        shME.getRange(mi + 1, 10).setValue(p.stok_untuk || '');
        shME.getRange(mi + 1, 12).setValue(p.penerima || '');
        shME.getRange(mi + 1, 16).setValue(p.no_inv || '');
        shME.getRange(mi + 1, 17).setValue(imgME);
        shME.getRange(mi + 1, 18).setValue(p.kondisi || 'Baru');
        break;
      }
    }
  } else if (action === 'add_barang_keluar') {
    var shK = ss.getSheetByName('BARANG KELUAR');
    var listK = (p.items && p.items.length) ? p.items : [p];
    listK.forEach(function(item) {
      var imgK = resolveImageCell(item.link_gambar, 'BK_' + (item.id || Date.now()));
      // Kolom I (index 8) menyimpan link gambar BARANG KELUAR
      shK.appendRow([
        item.id, item.tanggal, item.item_id, item.barcode, item.nama,
        item.konsumen, item.id_transaksi || '', item.jumlah, imgK,
        item.nama_lengkap, item.alamat || '', item.no_inv || '', '', item.kondisi || 'Baik'
      ]);
      adjustStock(item.item_id || item.nama, -(Number(item.jumlah) || 1));
    });
  } else if (action === 'edit_barang_keluar') {
    var shKE = ss.getSheetByName('BARANG KELUAR');
    var kVals = shKE.getDataRange().getValues();
    for (var ki = 1; ki < kVals.length; ki++) {
      if (String(kVals[ki][0]).trim() === String(p.id).trim()) {
        var imgKE = resolveImageCell(p.link_gambar, 'BK_' + p.id);
        shKE.getRange(ki + 1, 2).setValue(p.tanggal);
        shKE.getRange(ki + 1, 3).setValue(p.item_id);
        shKE.getRange(ki + 1, 4).setValue(p.barcode);
        shKE.getRange(ki + 1, 5).setValue(p.nama);
        shKE.getRange(ki + 1, 6).setValue(p.konsumen);
        shKE.getRange(ki + 1, 8).setValue(Number(p.jumlah) || 1);
        shKE.getRange(ki + 1, 9).setValue(imgKE); // Kolom I
        shKE.getRange(ki + 1, 10).setValue(p.nama_lengkap);
        shKE.getRange(ki + 1, 11).setValue(p.alamat || '');
        shKE.getRange(ki + 1, 12).setValue(p.no_inv || '');
        shKE.getRange(ki + 1, 14).setValue(p.kondisi || 'Baik');
        break;
      }
    }
  } else if (action === 'add_barang_ditarik') {
    var shT = ss.getSheetByName('Barang di Tarik');
    var imgT = resolveImageCell(p.link_gambar, 'BT_' + (p.id || Date.now()));
    shT.appendRow([
      p.id, p.tanggal || '', p.item_id || '', p.barcode, p.nama,
      p.konsumen, '', p.jumlah, '', p.nama_lengkap, p.tgl_tarik,
      p.kondisi || 'Baik', p.masuk_stok ? 'YA' : 'TIDAK', imgT
    ]);
    if (p.masuk_stok) {
      adjustStock(p.item_id || p.nama, Number(p.jumlah) || 1);
    }
  } else if (action === 'edit_barang_ditarik') {
    var shTE = ss.getSheetByName('Barang di Tarik');
    var tVals = shTE.getDataRange().getValues();
    for (var ti = 1; ti < tVals.length; ti++) {
      if (String(tVals[ti][0]).trim() === String(p.id).trim()) {
        var imgTE = resolveImageCell(p.link_gambar, 'BT_' + p.id);
        shTE.getRange(ti + 1, 11).setValue(p.tgl_tarik || '');
        shTE.getRange(ti + 1, 12).setValue(p.kondisi || 'Baik');
        shTE.getRange(ti + 1, 13).setValue(p.masuk_stok ? 'YA' : 'TIDAK');
        shTE.getRange(ti + 1, 14).setValue(imgTE);
        break;
      }
    }
  } else if (action === 'update_stok') {
    var shD = ss.getSheetByName('DAFTAR BARANG');
    var vals = shD.getDataRange().getValues();
    for (var i = 1; i < vals.length; i++) {
      if (String(vals[i][0]).trim() === String(p.id).trim() || String(vals[i][2]).trim() === String(p.id).trim()) {
        if (p.ket !== undefined) shD.getRange(i + 1, 5).setValue(p.ket || '');
        shD.getRange(i + 1, 6).setValue(Number(p.stok) || 0);
        break;
      }
    }
  } else if (action === 'add_daftar_barang' || action === 'add_master_item') {
    var shDB = ss.getSheetByName('DAFTAR BARANG');
    var dbVals = shDB.getDataRange().getValues();
    var targetName = String(p.nama || '').trim().toLowerCase();
    var exists = false;
    for (var d = 1; d < dbVals.length; d++) {
      if (String(dbVals[d][2] || dbVals[d][0] || '').trim().toLowerCase() === targetName) {
        exists = true;
        break;
      }
    }
    if (!exists && p.nama) {
      shDB.appendRow([p.id || p.nama, p.item_id || p.nama, p.nama, p.harga || '', p.ket || '', Number(p.stok) || 0]);
    }
  } else if (action === 'add_customer') {
    ss.getSheetByName('CUSTOMER').appendRow([p.nama]);
  } else if (action === 'add_plan_27') {
    var spec = 'Alat: ' + p.alat + (p.parameter ? ' | Parameter: ' + p.parameter : '') + (p.aksesoris ? ' | Aksesoris: ' + p.aksesoris : '');
    ss.getSheetByName('plan 27').appendRow([p.trx_id, p.tanggal, spec, p.sn, p.alat, p.konsumen, p.trx_id, 1, '-', spec, '', '', p.status || 'Planned']);
  } else if (action === 'update_plan_status') {
    var shP = ss.getSheetByName('plan 27');
    var pVals = shP.getDataRange().getValues();
    for (var j = 0; j < pVals.length; j++) {
      if (String(pVals[j][0]).trim() === p.trx_id) {
        shP.getRange(j + 1, 13).setValue(p.status || 'Planned');
        break;
      }
    }
  }

  return { status: 'success' };
}`;
