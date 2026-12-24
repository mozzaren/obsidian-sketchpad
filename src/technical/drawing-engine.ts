import type { LayerName, OraDocument, OraLayer, Point, SelectionBounds, SelectionTransform, StrokeParams, ToolName } from '../utilities/types';
import type { ViewTransform } from './view-transform';

export interface DrawingEngine {
	isDrawing(): boolean;

	setDocument(documentState: OraDocument, onLayerReady: () => void): void;

	setPaperColor(color: string): void;

	appendPoint(point: Point): void;
	beginStroke(layer: OraLayer, point: Point, stroke: StrokeParams & { tool: ToolName }, view?: ViewTransform): void;
	finishStroke(layer: OraLayer): void;
	// discards an in-progress stroke without committing it to history
	cancelStroke(): void;

	// appends browser-predicted points that extend the live preview slightly
	appendPredictedTail(points: Point[]): void;
	// removes any predicted points appended by appendPredictedTail
	rollbackPredictedTail(): void;

	// renders the flattened document
	renderBase(): void;

	// renders the in-progress drawing stroke
	drawPreview(layer: OraLayer, fallbackColor: string): void;

	// lasso select/transform tool support
	hasSelection(): boolean;
	getSelectionBounds(): SelectionBounds | null;
	beginSelection(layer: OraLayer, polygon: Point[]): void;
	drawSelectionPreview(layer: OraLayer, transform: SelectionTransform): void;
	commitSelection(layer: OraLayer, transform: SelectionTransform): void;
	cancelSelection(layer: OraLayer): void;
	// adds a texture for a layer already appended to the document (extra layers)
	addLayer(layer: OraLayer): void;
	// removes and destroys the texture of a layer already removed from the document
	removeLayer(name: string): void;
	refreshPreviewCaches(layer: OraLayer): void;
	// image placement (import): gizmo-driven transform preview and bake
	beginImagePlacement(layer: OraLayer, imageDataUrl: string): Promise<SelectionBounds | null>;
	drawImagePlacementPreview(layer: OraLayer, transform: SelectionTransform): void;
	commitImagePlacement(layer: OraLayer, transform: SelectionTransform): void;
	cancelImagePlacement(): void;

	// reads every layer's current pixels back into a plain <canvas>, for .ora export 
	snapshotLayerCanvases(): Promise<Map<LayerName, HTMLCanvasElement>>;

	sampleFlattenedPixel(x: number, y: number): { r: number; g: number; b: number; a: number } | null;

	canUndo(): boolean;
	canRedo(): boolean;
	undo(): void;
	redo(): void;

	destroy(): void;
}
