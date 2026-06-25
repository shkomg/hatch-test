const major = Number.parseInt(process.versions.node.split(".")[0] ?? "0", 10);

if (major !== 22) {
  throw new Error(
    `Node 22 is required. Current runtime is ${process.versions.node}. Run "nvm use" (project pins .nvmrc).`,
  );
}
