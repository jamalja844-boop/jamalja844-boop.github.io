const f = document.querySelector("form"), i = document.querySelector("#adres"), e = document.querySelector(".fout"), b = f.querySelector("button");
window.cleanStart.gegevens().then((g) => { i.value = g.adres; i.select(); });
f.addEventListener("submit", async (x) => { x.preventDefault(); e.textContent = ""; b.disabled = true; b.textContent = "Bezig met verbinden"; const r = await window.cleanStart.verbinden(i.value); if (!r.ok) { e.textContent = r.fout; b.disabled = false; b.textContent = "Verbinden"; i.focus(); } });
