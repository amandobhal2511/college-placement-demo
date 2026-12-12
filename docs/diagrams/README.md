# Architecture diagrams

| Diagram page | Main questions it answers |
| --- | --- |
| [System](SYSTEM.md) | What runs, how browser code fits together, what an HTTP request traverses, and where trust changes |
| [Authentication](AUTHENTICATION.md) | How signup, login, refresh, role routing, job deep links, recovery and logout work |
| [Recruitment](RECRUITMENT.md) | How jobs and applications move between states and how coordinators review candidates |
| [Data](DATA.md) | Which tables connect and how PDFs are validated, retained, served and removed |
| [Operations](OPERATIONS.md) | How email and maintenance run in local/production environments and what an on-premises proposal would reuse |

A solid arrow shows a current relationship unless a diagram is explicitly marked proposed. A dashed arrow in sequence diagrams represents a return or deferred event. These fenced Mermaid blocks are the canonical diagram sources. On GitHub, open the Markdown files after the branch is available. In VS Code, open one and use **Markdown: Open Preview** or **Open Preview to the Side**. Pan or zoom large diagrams as needed. [GitHub Mermaid support](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams) · [VS Code Markdown preview](https://code.visualstudio.com/docs/languages/markdown#mermaid-diagram-rendering)
