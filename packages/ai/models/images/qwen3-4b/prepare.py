"""准备本模型清单指定的权重。"""

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "support"))

from model_weights import prepare_model

if __name__ == "__main__":
    prepare_model(HERE / "model.json")
