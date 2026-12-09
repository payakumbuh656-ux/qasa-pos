import { labelMetode, labelTipe, rupiah } from '../lib/format'
import type { Pengaturan, Transaksi, TransaksiDetail } from '../types'

interface Props {
  trx: Transaksi
  items: TransaksiDetail[]
  pengaturan: Pengaturan
  kasir?: string
  pelanggan?: string | null
}

/** Struk 58mm. Elemen dengan id="area-struk" yang akan tercetak. */
export default function Struk({ trx, items, pengaturan, kasir, pelanggan }: Props) {
  return (
    <div id="area-struk" className="struk">
      <div className="struk-tengah">
        <b className="struk-toko">{pengaturan.nama_toko}</b>
        {pengaturan.alamat && <div>{pengaturan.alamat}</div>}
        {pengaturan.telepon && <div>Telp. {pengaturan.telepon}</div>}
      </div>
      <div className="struk-garis" />
      <div className="struk-baris"><span>No</span><span>{trx.no_transaksi}</span></div>
      <div className="struk-baris"><span>Waktu</span><span>{new Date(trx.created_at).toLocaleString('id-ID')}</span></div>
      {kasir && <div className="struk-baris"><span>Kasir</span><span>{kasir}</span></div>}
      <div className="struk-baris">
        <span>Pesanan</span>
        <span>{labelTipe[trx.tipe_pesanan]}{trx.meja ? ` · Meja ${trx.meja}` : ''}</span>
      </div>
      {pelanggan && <div className="struk-baris"><span>Pelanggan</span><span>{pelanggan}</span></div>}
      <div className="struk-garis" />
      {items.map((d, i) => (
        <div key={i}>
          <div>{d.nama_produk}</div>
          {d.catatan && <div className="struk-catatan">* {d.catatan}</div>}
          <div className="struk-baris"><span>{d.qty} x {rupiah(d.harga)}</span><span>{rupiah(d.subtotal)}</span></div>
        </div>
      ))}
      <div className="struk-garis" />
      <div className="struk-baris"><span>Subtotal</span><span>{rupiah(trx.subtotal)}</span></div>
      {trx.diskon > 0 && <div className="struk-baris"><span>Diskon</span><span>-{rupiah(trx.diskon)}</span></div>}
      {trx.pajak > 0 && <div className="struk-baris"><span>Pajak</span><span>{rupiah(trx.pajak)}</span></div>}
      <div className="struk-baris tebal"><span>TOTAL</span><span>{rupiah(trx.total)}</span></div>
      <div className="struk-baris"><span>{labelMetode[trx.metode_bayar]}</span><span>{rupiah(trx.bayar)}</span></div>
      {trx.metode_bayar === 'tunai' && <div className="struk-baris"><span>Kembali</span><span>{rupiah(trx.kembalian)}</span></div>}
      {trx.catatan && <><div className="struk-garis" /><div>Catatan: {trx.catatan}</div></>}
      {trx.status === 'batal' && <div className="struk-tengah struk-batal">*** DIBATALKAN ***</div>}
      <div className="struk-garis" />
      <div className="struk-tengah">{pengaturan.footer_struk}</div>
    </div>
  )
}
