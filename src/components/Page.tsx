import { ArrowButton, MainContainer } from "@chatscope/chat-ui-kit-react";
import { isTauri } from "@tauri-apps/api/core";
import type { ReactNode } from "react";
import { useNavigate } from "react-router";

export const Page = ({ children }: { children: ReactNode }) => {
	const navigate = useNavigate();
	return (
		<MainContainer className={isTauri() ? "page tauri" : "page"}>
			<section>
				<ArrowButton
					className="page-back"
					direction="left"
					aria-label="Back"
					onClick={() => {
						if (window.history.state?.idx > 0) navigate(-1);
						else navigate("/");
					}}
				/>
				{children}
			</section>
		</MainContainer>
	);
};
