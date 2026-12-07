"""Tests for the executed Colab deliverable notebook."""

from __future__ import annotations

from pathlib import Path

import nbformat

ROOT_DIR = Path(__file__).resolve().parent.parent
NOTEBOOK_PATH = ROOT_DIR / "deliverables" / "Klasifikasi_Kebisingan_Kota_Colab.ipynb"


def test_deliverable_notebook_exists_and_valid_format() -> None:
    assert NOTEBOOK_PATH.exists(), f"Missing notebook deliverable: {NOTEBOOK_PATH}"
    nb = nbformat.read(NOTEBOOK_PATH, as_version=4)
    assert len(nb.cells) >= 8, f"Expected >= 8 cells, found {len(nb.cells)}"
    code_cells = [c for c in nb.cells if c.cell_type == "code"]
    markdown_cells = [c for c in nb.cells if c.cell_type == "markdown"]
    assert len(code_cells) >= 5, "Notebook should contain >= 5 code cells"
    assert len(markdown_cells) >= 3, "Notebook should contain >= 3 markdown explanation cells"


def test_deliverable_notebook_executed_with_zero_errors() -> None:
    assert NOTEBOOK_PATH.exists(), f"Missing notebook deliverable: {NOTEBOOK_PATH}"
    nb = nbformat.read(NOTEBOOK_PATH, as_version=4)

    code_cells = [c for c in nb.cells if c.cell_type == "code"]
    executed_cells = [c for c in code_cells if c.get("execution_count") is not None]
    assert len(executed_cells) == len(code_cells), (
        f"Not all code cells were executed: {len(executed_cells)}/{len(code_cells)}"
    )

    cells_with_outputs = [c for c in code_cells if c.get("outputs")]
    assert len(cells_with_outputs) >= 3, (
        "Expected executed notebook to have rich outputs (tables/plots/logs)"
    )

    errors: list[str] = []
    for idx, cell in enumerate(code_cells):
        for out in cell.get("outputs", []):
            if out.get("output_type") == "error" or "ename" in out or "traceback" in out:
                errors.append(
                    f"Code cell #{idx} ({cell.get('execution_count')}): "
                    f"{out.get('ename', 'Error')}: {out.get('evalue', '')}"
                )

    assert not errors, "Notebook contains execution errors:\n" + "\n".join(errors)
