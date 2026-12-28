// Keep older browser saves and imported layouts aligned with the current labels.
window.normalizeMetodaBranchLayout = function (layout) {
  const root = layout?.contentTree;
  if (!root || !Array.isArray(layout.paths)) return layout;

  const retired = new Set(["branch-4", "branch-5", "branch-7"]);
  const removeLegacyLabels = (node) => {
    if (!Array.isArray(node.children)) return;
    node.children = node.children.filter(({branch}) => !retired.has(branch));
    node.children.forEach(removeLegacyLabels);
  };
  removeLegacyLabels(root);
  layout.paths = layout.paths.filter(({id}) => id !== "branch-7");

  const defaults = window.METODA_BRANCH_DATA;
  const findBranch = (node, id) => {
    if (node.branch === id) return node;
    for (const child of node.children ?? []) {
      const match = findBranch(child, id);
      if (match) return match;
    }
  };

  if (!findBranch(root, "branch-8")) {
    const {children, ...label} = findBranch(defaults.contentTree, "branch-8");
    (root.children ??= []).push(label);
  }
  if (!layout.paths.some(({id}) => id === "branch-8")) {
    layout.paths.push({...defaults.paths.find(({id}) => id === "branch-8")});
  }

  // Lift exit out of older drafts without touching its saved SVG path.
  const exit = findBranch(root, "branch-2");
  if (exit && !(root.children ?? []).includes(exit)) {
    const detachExit = (node) => {
      if (!Array.isArray(node.children)) return;
      node.children = node.children.filter((child) => child !== exit);
      node.children.forEach(detachExit);
    };
    detachExit(root);
    (root.children ??= []).push(exit);
  }
  return layout;
};
