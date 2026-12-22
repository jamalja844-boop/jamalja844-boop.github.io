from . import models  # noqa: F401  (alle tabellen registreren)
from .core.manage import main

if __name__ == "__main__":
    raise SystemExit(main())
