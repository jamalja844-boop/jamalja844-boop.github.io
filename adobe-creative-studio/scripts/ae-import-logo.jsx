// Clean Creative Studio - import the ORIGINAL company logo into the active After Effects comp.
// Run in After Effects: File > Scripts > Run Script File... > choose this file.
// Reads only ~/.adobe-mcp/brand/logo/, imports (never modifies) the file, adds it as a layer named "LOGO".
(function () {
    var dir = new Folder(Folder("~").fsName + "/.adobe-mcp/brand/logo");
    var prefer = ["clean-schoonmaakbedrijf-logo-master.ai", "clean-schoonmaakbedrijf-logo-master.pdf",
                  "clean-schoonmaakbedrijf-logo-master.svg", "clean-schoonmaakbedrijf-logo-master.png",
                  "clean-schoonmaakbedrijf-logo.png"];
    var useWhite = confirm("Use the WHITE logo (for dark backgrounds)?\nYes = white, No = colour");
    if (useWhite) prefer = ["clean-schoonmaakbedrijf-logo-master-wit.png", "clean-schoonmaakbedrijf-logo-wit.png"];
    var file = null;
    for (var i = 0; i < prefer.length; i++) { var f = new File(dir.fsName + "/" + prefer[i]); if (f.exists) { file = f; break; } }
    if (!file) { alert("No logo found in " + dir.fsName); return; }
    var comp = app.project.activeItem;
    if (!(comp && comp instanceof CompItem)) { alert("Open/select a composition first (e.g. one made by the MCP)."); return; }
    app.beginUndoGroup("Import original logo");
    var item = app.project.importFile(new ImportOptions(file));
    var layer = comp.layers.add(item);
    layer.name = "LOGO";
    var s = Math.min(100, 100 * (comp.width * 0.6) / item.width);
    layer.property("Scale").setValue([s, s]);
    app.endUndoGroup();
    if (item.width < comp.width * 0.4) alert("Warning: logo is only " + item.width + "px wide. Ask for the high-resolution master logo for HD/4K output.");
})();
