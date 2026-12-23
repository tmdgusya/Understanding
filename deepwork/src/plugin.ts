// The code plugin Deepwork runs in its isolated process: the map's reducers, no tools of its own. `deepwork-dev` bundles
// this file and what it imports into plugin/understanding.mjs.
import { definePlugin, servePlugin } from "@deepwork/sdk";
import pkg from "../../package.json" with { type: "json" };
import { map, PACKAGE_ID } from "./map.ts";

servePlugin(definePlugin({ name: PACKAGE_ID, version: pkg.version, tools: [], objects: [map] }));
