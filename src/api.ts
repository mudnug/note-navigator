export interface CategorizedNoteValues {
	title: string;
	details: string;
}

export interface CategorizedNoteModalButton {
	id: string;
	text: string;
	transfersContent?: boolean;
	onClick(values: CategorizedNoteValues): void;
}

export interface CategorizedNoteInitialValues {
	title?: string;
	details?: string;
}

export interface NoteNavigatorAPI {
	apiVersion: 1;
	openCategorizedNoteModal(initialValues?: CategorizedNoteInitialValues): void;
	registerCategorizedNoteModalButton(button: CategorizedNoteModalButton): () => void;
}

export function createNoteNavigatorAPI(): NoteNavigatorAPI {
	return {
		apiVersion: 1,
		openCategorizedNoteModal: () => {
			throw new Error('Note Navigator API is not initialized.');
		},
		registerCategorizedNoteModalButton: () => {
			throw new Error('Note Navigator API is not initialized.');
		},
	};
}

export const NoteNavigatorAPI: NoteNavigatorAPI = createNoteNavigatorAPI();

export const openCategorizedNoteModal = (initialValues?: CategorizedNoteInitialValues): void =>
	NoteNavigatorAPI.openCategorizedNoteModal(initialValues);
export const registerCategorizedNoteModalButton = (button: CategorizedNoteModalButton): (() => void) =>
	NoteNavigatorAPI.registerCategorizedNoteModalButton(button);
export const apiVersion = NoteNavigatorAPI.apiVersion;

export default NoteNavigatorAPI;
