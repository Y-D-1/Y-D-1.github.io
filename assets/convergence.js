(() => {
  "use strict";
  document.addEventListener("reader:change", buildMap);
  buildMap();

  function buildMap() {
    const figure = document.querySelector('figure[data-convergence="diagram"]');
    if (!figure || figure.classList.contains("interactive-convergence")) return;
    const example = document.querySelector('[data-convergence="example"]');
    const egorov = document.querySelector('[data-convergence="egorov"]');
    const riesz = document.querySelector('[data-convergence="riesz"]');
    const nodes = ["一致收敛", "处处收敛", "几乎处处收敛", "依测度收敛"];
    const directions = [
      {
        label: "同一个 N",
        explanation: "一致收敛给出的起始项 N 对所有点同时有效，固定任意一点，仍能用这个 N"
      },
      {
        label: "Egorov 定理",
        condition: "有限测度，舍去小集",
        heading: "舍去多小的集合才能得到一致收敛？",
        explanation: "在有限测度集上，给定任意 δ > 0，都可以舍去一个测度小于 δ 的例外集，使函数列在余下的集合上一致收敛",
        theorem: egorov
      },
      {
        label: "例外集为空",
        explanation: "处处收敛时，可以把例外集取成空集，而空集的测度为零"
      },
      {
        label: "除去零测集",
        heading: "为什么要除去零测集？",
        explanation: "设函数列在 [0, 1] 的原点交替取 1 和 −1，在其他点恒为零，则它几乎处处收敛到零，却在原点没有极限"
      },
      {
        label: "μ(E) < ∞",
        heading: "为什么要假设测度有限？",
        explanation: "证明中要对误差集的尾并使用测度的上连续性，有限测度保证了这一步成立. 去掉这个条件，即使处处收敛，也未必依测度收敛",
        counterexample: "infinite",
        theorem: riesz
      },
      {
        label: "Riesz 子列定理",
        condition: "取子列",
        heading: "为什么要取子列？",
        explanation: "依测度收敛时，总能抽出几乎处处收敛到同一极限的子列，无需假设测度有限. 下面的例子说明，整列甚至可以处处不收敛",
        counterexample: "dyadic",
        theorem: riesz
      }
    ];

    function element(tag, className, text) {
      const el = document.createElement(tag);
      if (className) el.className = className;
      if (text) el.textContent = text;
      return el;
    }

    function sourceLink(source, title) {
      const link = element("a", "relation-source", title);
      link.href = "#" + source.id;
      return link;
    }

    // Copy the original MathML before typesetting, keeping the only permanent IDs in the text.
    function copyText(source) {
      const copy = source.cloneNode(true);
      copy.removeAttribute("id");
      for (const el of copy.querySelectorAll("[id]")) el.removeAttribute("id");
      for (const link of copy.querySelectorAll(".permalink")) link.remove();
      return copy;
    }

    function explain(direction, title, id) {
      const panel = element("div", "relation-panel");
      panel.id = id;
      panel.hidden = true;
      panel.setAttribute("role", "region");
      panel.setAttribute("aria-label", title);
      const header = element("div", "relation-heading");
      const close = element("button", "relation-close", "收起");
      close.type = "button";
      close.addEventListener("click", () => collapse());
      header.append(element("strong", "", title), close);
      panel.append(header, element("p", "", direction.explanation));
      if (direction.counterexample) {
        const counter = element("p");
        const part = example.querySelector('[data-example="' + direction.counterexample + '"]');
        counter.append(sourceLink(example, "例 3.2"), "　", copyText(part));
        panel.append(counter);
      }
      if (direction.theorem) {
        const theorem = direction.theorem;
        const name = theorem.querySelector(".theorem-title strong").textContent;
        panel.append(sourceLink(theorem, name));
        for (const paragraph of theorem.querySelectorAll(":scope > p:not(.theorem-title)")) {
          panel.append(copyText(paragraph));
        }
        const proof = theorem.nextElementSibling;
        for (const child of proof.children) panel.append(copyText(child));
      }
      return panel;
    }

    let current;
    function collapse(restoreFocus = true) {
      if (!current) return;
      current.panel.hidden = true;
      current.button.setAttribute("aria-expanded", "false");
      if (restoreFocus) current.button.focus({preventScroll: true});
      current = null;
    }

    const map = element("div", "convergence-map");
    map.setAttribute("role", "group");
    map.setAttribute("aria-label", "收敛方式之间的推导，选择箭头查看条件与反例");
    const panels = element("div", "relation-panels");
    const hint = element("span", "relation-hint", "点箭头查看条件与反例");
    for (let i = 0; i < nodes.length; i++) {
      map.append(element("span", "convergence-mode", nodes[i]));
      if (i === nodes.length - 1) break;
      const pair = element("div", "relation-pair");
      for (const reverse of [0, 1]) {
        const index = 2 * i + reverse;
        const direction = directions[index];
        const relation = nodes[i + reverse] + " → " + nodes[i + 1 - reverse];
        const title = direction.heading || relation;
        const panel = explain(direction, title, "convergence-detail-" + index);
        const button = element("button", "relation-arrow");
        button.type = "button";
        button.setAttribute("aria-label", [title, direction.label, direction.condition, direction.heading && relation].filter(Boolean).join("，"));
        button.setAttribute("aria-expanded", "false");
        button.setAttribute("aria-controls", panel.id);
        const label = element("span", "relation-label", direction.label);
        if (direction.condition) label.append(element("small", "", direction.condition));
        button.append(label, element("span", "arrow-line"));
        button.addEventListener("click", () => {
          const isOpen = !panel.hidden;
          collapse(false);
          if (isOpen) return;
          current = {button, panel};
          button.setAttribute("aria-expanded", "true");
          panel.hidden = false;
          if (panel.getBoundingClientRect().top > window.innerHeight - 110) {
            figure.scrollIntoView({block: "start"});
          }
        });
        pair.append(button);
        panels.append(panel);
      }
      map.append(pair);
    }

    figure.addEventListener("keydown", event => {
      if (event.key === "Escape" && current) {
        event.preventDefault();
        collapse();
      }
    });
    const caption = figure.querySelector("figcaption");
    caption.before(map);
    caption.append(hint);
    figure.append(panels);
    figure.classList.add("interactive-convergence");
  }
})();
