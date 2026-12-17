//! Ikona i opis wbudowane w kalkmate-admin.exe (zasób Windows) — bez tego skróty
//! (pulpit, menu Start, pasek zadań) i Eksplorator pokazują ogólną ikonę programu.
//! Ikona okna w czasie działania jest ustawiana osobno w main.rs (`with_icon`).

fn main() {
    println!("cargo:rerun-if-changed=../../assets/icon.ico");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    let mut res = winresource::WindowsResource::new();
    res.set_icon("../../assets/icon.ico")
        .set("ProductName", "KalkMate Admin")
        .set("FileDescription", "KalkMate Admin")
        .set("CompanyName", "KalkMate");
    if let Err(e) = res.compile() {
        // brak rc.exe (Windows SDK) nie blokuje buildu — tylko exe bez ikony
        println!("cargo:warning=Nie wbudowano ikony w exe: {e}");
    }
}
