"""Read shared game data from Python asset builders, using the game's Node runtime."""
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parent.parent


def gun_catalog():
    try:
        result = subprocess.run(
            ["node", "--input-type=module", "-e", """
import { GUNS } from "./shared/src/weapons.ts";
import { validateGunMarkers } from "./shared/src/map.ts";
validateGunMarkers();
process.stdout.write(JSON.stringify(GUNS));
"""],
            cwd=ROOT, check=True, capture_output=True, text=True,
        )
    except FileNotFoundError:
        raise ValueError("Node 24 is required. Set PATH as shown in README.md.") from None
    except subprocess.CalledProcessError as error:
        detail = next((line for line in error.stderr.splitlines() if line.startswith("Error: ")), "")
        raise ValueError(f"Could not read the gun catalogue with Node 24. {detail or 'Check PATH and shared/src/weapons.ts.'}") from None
    return json.loads(result.stdout)
