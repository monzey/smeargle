{
  lib,
  stdenv,
  buildNpmPackage,
  importNpmLock,
  nodejs_22,
  autoPatchelfHook,
}:

let
  pkg = builtins.fromJSON (builtins.readFile ./package.json);
in
buildNpmPackage {
  pname = pkg.name;
  version = pkg.version;

  src = lib.fileset.toSource {
    root = ./.;
    fileset = lib.fileset.unions [
      ./package.json
      ./package-lock.json
      ./tsconfig.json
      ./src
      ./presets
      ./skills
    ];
  };

  nodejs = nodejs_22;
  npmDeps = importNpmLock { npmRoot = ./.; };
  npmConfigHook = importNpmLock.npmConfigHook;

  nativeBuildInputs = [ autoPatchelfHook ];
  buildInputs = [ stdenv.cc.cc.lib ];

  postInstall = ''
    rm -rf "$out/lib/node_modules/smeargle/node_modules/@resvg/"*-musl
  '';

  meta = {
    description = pkg.description;
    mainProgram = "smeargle";
    platforms = lib.platforms.linux;
  };
}
