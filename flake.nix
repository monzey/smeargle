{
  description = "Smeargle, harness de maquettage visuel multi-domaines (mini-DSL -> SVG/PNG + lint + boucle visuelle LLM)";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs =
    { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" ];
      forAllSystems = nixpkgs.lib.genAttrs systems;
    in
    {
      packages = forAllSystems (system: {
        default = nixpkgs.legacyPackages.${system}.callPackage ./package.nix { };
      });

      devShells = forAllSystems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
        in
        {
          default = pkgs.mkShell {
            packages = [ pkgs.nodejs_22 ];
          };
        }
      );

      homeModules.default =
        { lib, pkgs, ... }:
        let
          roots = [
            ".agents/skills"
            ".claude/skills"
            ".grok/skills"
          ];
          skillNames = [
            "smeargle"
            "smeargle-verify"
          ];
          skillEntries = lib.concatMap (
            root:
            map (name: {
              name = "${root}/${name}";
              value = {
                source = ./skills/${name};
              };
            }) skillNames
          ) roots;
        in
        {
          home.packages = [ self.packages.${pkgs.stdenv.hostPlatform.system}.default ];
          home.file = builtins.listToAttrs skillEntries;
        };
    };
}
