"use client";

import { useRef } from "react";
import GraphEditor, {
  type GraphEditorHandle,
  type SectionGroup,
  type SnapshotEntry,
} from "@/components/editor/GraphEditor";
import VersionPanel from "@/components/editor/VersionPanel";

interface MapWorkspaceProps {
  mapId: string;
  jobName: string;
  initialSnapshot: Record<string, SnapshotEntry>;
  sectionGroups: SectionGroup[];
}

export default function MapWorkspace({
  mapId,
  jobName,
  initialSnapshot,
  sectionGroups,
}: MapWorkspaceProps) {
  const editorRef = useRef<GraphEditorHandle>(null);

  return (
    <>
      <GraphEditor
        ref={editorRef}
        mapId={mapId}
        jobName={jobName}
        initialSnapshot={initialSnapshot}
        sectionGroups={sectionGroups}
      />
      <div style={{ marginTop: 16 }}>
        <VersionPanel
          mapId={mapId}
          getCurrentSnapshot={() => editorRef.current?.getSnapshot()}
        />
      </div>
    </>
  );
}
